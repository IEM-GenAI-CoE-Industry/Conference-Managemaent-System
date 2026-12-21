
import logging
import os
from pathlib import Path

import backend.models  # noqa: F401
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse

from backend.database import Base, SessionLocal, engine, upgrade_sqlite_schema
from backend.models import User
from backend.auth import router as auth_router, user_directory_router
from backend.auth import hash_password, verify_password
from backend.routers import (
    conferences_router,
    sessions_router,
    sponsors_router,
    resource_forecast_router,
    feedback_router,
    dashboard_router,
    registrations_router,
    payments_router,
    attendance_router,
    bottleneck_router,
    reviewer_workload_router,
)
from backend.routers import (
    reviews_router,
    announcements_router,
    search_router,
    certificates_router,
    submissions_router,
)

def migrate_participant_roles() -> None:
    demo_account_renames = (
        ("participant@demo.com", "volunteer@demo.com", "Demo Volunteer"),
    )

    with SessionLocal() as db:
        retired_demo_users = (
            db.query(User)
            .filter(
                User.email.in_(
                    ("participant2@demo.com", "volunteer2@demo.com")
                )
            )
            .all()
        )
        for user in retired_demo_users:
            registration_ids = [
                registration_id
                for (registration_id,) in db.query(
                    backend.models.Registration.id
                )
                .filter(backend.models.Registration.user_id == user.id)
                .all()
            ]
            db.query(backend.models.Payment).filter(
                backend.models.Payment.user_id == user.id
            ).delete(synchronize_session=False)
            if registration_ids:
                db.query(backend.models.Payment).filter(
                    backend.models.Payment.registration_id.in_(registration_ids)
                ).delete(synchronize_session=False)
            db.query(backend.models.Attendance).filter(
                backend.models.Attendance.user_id == user.id
            ).delete(synchronize_session=False)
            db.query(backend.models.Feedback).filter(
                backend.models.Feedback.user_id == user.id
            ).delete(synchronize_session=False)
            db.query(backend.models.Registration).filter(
                backend.models.Registration.user_id == user.id
            ).delete(synchronize_session=False)
            db.delete(user)

        for old_email, new_email, new_name in demo_account_renames:
            legacy_user = db.query(User).filter(User.email == old_email).first()
            if not legacy_user:
                continue

            new_email_user = db.query(User).filter(User.email == new_email).first()
            if new_email_user is None or new_email_user.id == legacy_user.id:
                legacy_user.email = new_email
                name_conflict = (
                    db.query(User.id)
                    .filter(User.username == new_name, User.id != legacy_user.id)
                    .first()
                )
                if name_conflict is None:
                    legacy_user.username = new_name

        db.query(User).filter(User.role == "participant").update(
            {User.role: "volunteer"},
            synchronize_session=False,
        )
        db.commit()


def ensure_demo_seed() -> None:
    if os.getenv("CMS_ENABLE_DEMO_SEED", "false").lower() not in {
        "1", "true", "yes"
    }:
        return

    try:
        with SessionLocal() as db:
            needed_demo_emails = {
                "organizer@demo.com",
                "volunteer@demo.com",
                "author@demo.com",
                "reviewer@demo.com",
                "speaker@demo.com",
            }

            existing_emails = {
                email
                for (email,) in db.query(backend.models.User.email).all()
            }

            has_conferences = (
                db.query(backend.models.Conference.id).first() is not None
            )

            if not has_conferences or not needed_demo_emails.issubset(
                existing_emails
            ):
                db.close()
                engine.dispose()

                from backend.seed_demo import seed
                seed()
                return

            # Demo credentials are part of the public local-development contract.
            # Reconcile them on startup so local demo accounts remain usable.
            demo_accounts = {
                "organizer@demo.com": ("Demo Organizer", "organizer"),
                "volunteer@demo.com": ("Demo Volunteer", "volunteer"),
                "author@demo.com": ("Demo Author", "author"),
                "reviewer@demo.com": ("Demo Reviewer", "reviewer"),
                "speaker@demo.com": ("Demo Speaker", "speaker"),
            }

            changed = False

            for email, (name, role) in demo_accounts.items():
                user = (
                    db.query(backend.models.User)
                    .filter(backend.models.User.email == email)
                    .first()
                )

                if user and not verify_password("demo123", user.password):
                    user.password = hash_password("demo123")
                    changed = True

                if user and not user.is_active:
                    user.is_active = True
                    changed = True

                if user and user.username != name:
                    user.username = name
                    changed = True

                if user and user.role != role:
                    user.role = role
                    changed = True

            if changed:
                db.commit()

    except Exception:
        logging.getLogger("cms.api").exception(
            "Failed to reconcile demo seed accounts"
        )


Base.metadata.create_all(bind=engine)
upgrade_sqlite_schema()
migrate_participant_roles()
ensure_demo_seed()


logging.basicConfig(
    level=os.getenv("LOG_LEVEL", "INFO").upper(),
    format="%(asctime)s %(levelname)s %(name)s %(message)s",
)

logger = logging.getLogger("cms.api")

app = FastAPI(
    title="Conference Management System",
    version="1.0.0",
    description="Working prototype for conference lifecycle management",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.get("/")
def home():
    return {
        "message": "Conference Management System API is running"
    }


@app.get("/health", tags=["Health"])
def health():
    return {
        "status": "healthy",
        "service": "conference-management-system",
        "version": app.version,
    }


@app.get("/favicon.ico", include_in_schema=False)
async def favicon():
    favicon_path = (
        Path(__file__).resolve().parent / "static" / "favicon.ico"
    )

    if favicon_path.exists():
        return FileResponse(favicon_path)

    return {"detail": "Favicon not found"}


app.include_router(auth_router)
app.include_router(user_directory_router)
app.include_router(conferences_router.router)
app.include_router(sessions_router.router)
app.include_router(sessions_router.rooms_router)
app.include_router(sponsors_router.router, prefix="/sponsors")
app.include_router(
    sponsors_router.exhibitor_router,
    prefix="/exhibitors",
    tags=["Exhibitors"],
)
app.include_router(resource_forecast_router.router)
app.include_router(registrations_router.router)
app.include_router(payments_router.router)
app.include_router(attendance_router.router)
app.include_router(
    feedback_router.router,
    prefix="/feedback",
    tags=["Participant Feedback"],
)
app.include_router(
    dashboard_router.router,
    prefix="/dashboard",
    tags=["Conference Dashboard"],
)
app.include_router(bottleneck_router.router)
app.include_router(reviewer_workload_router.router)
app.include_router(reviewer_workload_router.submission_router)
app.include_router(submissions_router.router)
app.include_router(reviews_router.router)
app.include_router(announcements_router.router)
app.include_router(search_router.router)
app.include_router(certificates_router.router)
