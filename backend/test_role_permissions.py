from datetime import datetime

import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.auth import hash_password
from backend.database import Base, get_db
import backend.main as main
from backend.main import app
from backend.models import (
    Attendance,
    Conference,
    Feedback,
    Payment,
    Registration,
    Session,
    User,
)
ROLES = [
    "organizer",
    "volunteer",
    "author",
    "reviewer",
    "speaker",
]


@pytest.fixture
def test_context(tmp_path):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'role_tests.db'}",
        connect_args={"check_same_thread": False},
    )

    TestSession = sessionmaker(bind=engine)
    Base.metadata.create_all(bind=engine)

    user_ids = {}

    with TestSession() as db:
        for role in ROLES:
            user = User(
                username=f"test_{role}",
                email=f"{role}@test.com",
                password=hash_password("password123"),
                role=role,
                is_active=True,
            )
            db.add(user)
            db.flush()
            user_ids[role] = user.id

        conference = Conference(
            title="Role Test Conference",
            description="Temporary test conference",
            location="Test Campus",
            start_date="2026-10-15",
            end_date="2026-10-16",
            organizer_id=user_ids["organizer"],
        )

        db.add(conference)
        db.commit()
        conference_id = conference.id

    def override_get_db():
        with TestSession() as db:
            yield db

    previous_overrides = app.dependency_overrides.copy()
    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as client:
            headers = {}

            for role in ROLES:
                response = client.post(
                    "/auth/login",
                    json={
                        "email": f"{role}@test.com",
                        "password": "password123",
                        "role": role,
                    },
                )

                assert response.status_code == 200, response.text

                token = response.json()["access_token"]

                headers[role] = {
                    "Authorization": f"Bearer {token}"
                }

            yield client, headers, user_ids, conference_id

    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous_overrides)
        engine.dispose()


@pytest.mark.parametrize(
    "role, endpoint",
    [
        ("organizer", "/users/speakers"),
        ("volunteer", "/users/speakers"),
        ("author", "/submissions/me"),
        ("reviewer", "/reviews/mine"),
        ("speaker", "/sessions/my-schedule"),
    ],
)
def test_allowed_role_actions(test_context, role, endpoint):
    client, headers, _, _ = test_context

    response = client.get(
        endpoint,
        headers=headers[role],
    )

    assert response.status_code == 200, response.text


@pytest.mark.parametrize(
    "role",
    ["author", "reviewer", "speaker"],
)
def test_organizer_only_access(test_context, role):
    client, headers, _, _ = test_context

    response = client.get(
        "/users/speakers",
        headers=headers[role],
    )

    assert response.status_code == 403, response.text
    assert response.json().get("detail")


@pytest.mark.parametrize(
    "role",
    ["organizer", "volunteer", "author", "speaker"],
)
def test_reviewer_only_access(test_context, role):
    client, headers, _, _ = test_context

    response = client.get(
        "/reviews/mine",
        headers=headers[role],
    )

    assert response.status_code == 403, response.text
    assert response.json().get("detail")


@pytest.mark.parametrize(
    "role",
    ["author", "reviewer", "speaker"],
)
def test_cannot_generate_another_users_certificate(
    test_context, role
):
    client, headers, user_ids, conference_id = test_context

    response = client.post(
        "/certificates/generate",
        headers=headers[role],
        json={
            "conference_id": conference_id,
            "user_id": user_ids["organizer"],
        },
    )

    assert response.status_code == 403, response.text
    assert "yourself" in response.json()["detail"].lower()


def test_organizer_can_generate_certificate(test_context):
    client, headers, user_ids, conference_id = test_context

    response = client.post(
        "/certificates/generate",
        headers=headers["organizer"],
        json={
            "conference_id": conference_id,
            "user_id": user_ids["volunteer"],
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["user_id"] == user_ids["volunteer"]


def test_volunteer_can_use_dashboard_and_operational_modules(test_context):
    client, headers, _, conference_id = test_context

    dashboard = client.get(
        f"/dashboard/stats?conference_id={conference_id}",
        headers=headers["volunteer"],
    )
    speakers = client.get("/sessions/speakers", headers=headers["volunteer"])
    attendance = client.get("/attendance/options", headers=headers["volunteer"])

    assert dashboard.status_code == 200, dashboard.text
    assert "total_revenue" not in dashboard.json()
    assert "reviewer_workload_summary" not in dashboard.json()
    assert speakers.status_code == 200, speakers.text
    assert attendance.status_code == 200, attendance.text


def test_volunteer_can_manage_sponsors(test_context):
    client, headers, _, conference_id = test_context

    response = client.post(
        "/sponsors/",
        headers=headers["volunteer"],
        json={
            "conference_id": conference_id,
            "name": "Volunteer Managed Sponsor",
            "tier": "gold",
        },
    )

    assert response.status_code == 201, response.text


def test_volunteer_can_create_an_account(test_context):
    client, _, _, _ = test_context

    response = client.post(
        "/auth/register",
        json={
            "name": "New Volunteer",
            "email": "new.volunteer@test.com",
            "password": "password123",
            "role": "volunteer",
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["role"] == "volunteer"


@pytest.mark.parametrize(
    "endpoint",
    [
        "/payments/manage",
        "/payments/me",
        "/submissions/",
        "/reviewers/workload?conference_id=1",
        "/reviews/mine",
        "/feedback/?conference_id=1",
        "/feedback/summary?conference_id=1",
        "/registrations/me",
    ],
)
def test_volunteer_is_denied_restricted_modules(test_context, endpoint):
    client, headers, _, _ = test_context

    response = client.get(endpoint, headers=headers["volunteer"])

    assert response.status_code == 403, response.text
    assert response.json().get("detail")


def test_volunteer_can_issue_certificate_for_another_attendee(test_context):
    client, headers, user_ids, conference_id = test_context

    response = client.post(
        "/certificates/generate",
        headers=headers["volunteer"],
        json={
            "conference_id": conference_id,
            "user_id": user_ids["author"],
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["user_id"] == user_ids["author"]


def test_startup_migrates_participant_roles_and_demo_credentials(
    tmp_path, monkeypatch
):
    engine = create_engine(
        f"sqlite:///{tmp_path / 'role_migration.db'}",
        connect_args={"check_same_thread": False},
    )
    TestSession = sessionmaker(bind=engine)
    Base.metadata.create_all(bind=engine)

    with TestSession() as db:
        retired_user = User(
            username="Demo Volunteer 2",
            email="volunteer2@demo.com",
            password=hash_password("demo123"),
            role="volunteer",
        )
        db.add_all(
            [
                User(
                    username="Demo Participant",
                    email="participant@demo.com",
                    password=hash_password("demo123"),
                    role="participant",
                ),
                User(
                    username="Legacy Participant",
                    email="legacy@example.com",
                    password=hash_password("password123"),
                    role="participant",
                ),
                retired_user,
            ]
        )
        db.flush()
        conference = Conference(title="Retired Volunteer Conference")
        db.add(conference)
        db.flush()
        session = Session(
            conference_id=conference.id,
            title="Demo Session",
            start_time=datetime(2026, 10, 15, 10, 0),
            end_time=datetime(2026, 10, 15, 11, 0),
            room_capacity=10,
        )
        db.add(session)
        db.flush()
        registration = Registration(
            user_id=retired_user.id,
            conference_id=conference.id,
            category="student",
        )
        db.add(registration)
        db.flush()
        db.add_all(
            [
                Payment(
                    registration_id=registration.id,
                    user_id=retired_user.id,
                    amount=1000,
                ),
                Attendance(
                    user_id=retired_user.id,
                    session_id=session.id,
                    attended=True,
                ),
                Feedback(
                    user_id=retired_user.id,
                    session_id=session.id,
                    conference_id=conference.id,
                    rating=4,
                ),
            ]
        )
        db.commit()

    monkeypatch.setattr(main, "SessionLocal", TestSession)
    try:
        main.migrate_participant_roles()

        with TestSession() as db:
            demo_user = db.query(User).filter_by(
                email="volunteer@demo.com"
            ).one()
            legacy_user = db.query(User).filter_by(
                email="legacy@example.com"
            ).one()

            assert demo_user.username == "Demo Volunteer"
            assert demo_user.role == "volunteer"
            assert legacy_user.role == "volunteer"
            assert db.query(User).filter_by(
                email="volunteer2@demo.com"
            ).first() is None
            assert db.query(Registration).count() == 0
            assert db.query(Payment).count() == 0
            assert db.query(Attendance).count() == 0
            assert db.query(Feedback).count() == 0
    finally:
        engine.dispose()