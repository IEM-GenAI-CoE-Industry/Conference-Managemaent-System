import pytest

from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from backend.auth import hash_password
from backend.database import Base, get_db
from backend.main import app
from backend.models import User, Conference


ROLES = [
    "organizer",
    "participant",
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
        ("participant", "/registrations/me"),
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
    ["participant", "author", "reviewer", "speaker"],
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
    ["organizer", "participant", "author", "speaker"],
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
    ["participant", "author", "reviewer", "speaker"],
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
            "user_id": user_ids["participant"],
        },
    )

    assert response.status_code == 201, response.text
    assert response.json()["user_id"] == user_ids["participant"]