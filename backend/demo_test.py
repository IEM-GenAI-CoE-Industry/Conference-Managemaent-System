"""Smoke test for the working prototype. Run after: python -m backend.seed_demo"""
from fastapi.testclient import TestClient
from backend.main import app

client = TestClient(app)

def login(email):
    r = client.post("/auth/login", json={"email": email, "password": "demo123"})
    assert r.status_code == 200, r.text
    return {"Authorization": f"Bearer {r.json()['access_token']}"}


def run():
    assert client.get("/health").status_code == 200
    organizer = login("organizer@demo.com")
    volunteer = login("volunteer@demo.com")
    author = login("author@demo.com")

    profile = client.get("/auth/me", headers=volunteer)
    assert profile.status_code == 200, profile.text
    assert profile.json()["email"] == "volunteer@demo.com"

    updated = client.patch(
        "/auth/profile",
        headers=volunteer,
        json={"name": "Demo Volunteer Updated", "email": "volunteer.updated@demo.com", "password": "newpassword123"},
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["name"] == "Demo Volunteer Updated"

    login_again = client.post("/auth/login", json={"email": "volunteer.updated@demo.com", "password": "newpassword123"})
    assert login_again.status_code == 200, login_again.text
    updated_volunteer = {"Authorization": f"Bearer {login_again.json()['access_token']}"}

    reviewer_dir = client.get("/users/reviewers", headers=organizer)
    assert reviewer_dir.status_code == 200, reviewer_dir.text
    assert isinstance(reviewer_dir.json(), list) and len(reviewer_dir.json()) >= 1

    speaker_dir = client.get("/users/speakers", headers=organizer)
    assert speaker_dir.status_code == 200, speaker_dir.text
    assert isinstance(speaker_dir.json(), list) and len(speaker_dir.json()) >= 1

    # Direct API role-enforcement checks (not just frontend route visibility).
    # Reviewer directories remain restricted; volunteers can manage operational modules.
    assert client.get("/users/reviewers").status_code == 401
    assert client.get("/users/reviewers", headers=volunteer).status_code == 403
    assert client.get("/users/speakers").status_code == 401
    assert client.get("/users/speakers", headers=volunteer).status_code == 200
    assert client.get("/resources/forecast?conference_id=1", headers=volunteer).status_code == 200
    assert client.post("/resources/forecast/config?conference_id=1", headers=volunteer, json={"attendance_rate_percent": 75}).status_code == 200
    assert client.get("/payments/me", headers=volunteer).status_code == 403
    assert client.get("/registrations/me", headers=volunteer).status_code == 403
    assert client.get("/feedback/?conference_id=1", headers=volunteer).status_code == 403

    checks = [
        ("/auth/me", organizer),
        ("/conferences/", None),
        ("/conferences/1", None),
        ("/conferences/1/agenda", None),
        ("/dashboard/stats?conference_id=1", organizer),
        ("/dashboard/stats?conference_id=1", volunteer),
        ("/resources/forecast?conference_id=1", organizer),
        ("/resources/forecast?conference_id=1", volunteer),
        ("/rooms/utilization?conference_id=1", None),
        ("/rooms/suggestions?conference_id=1", None),
        ("/bottlenecks?conference_id=1", organizer),
        ("/bottlenecks/summary?conference_id=1", organizer),
        ("/reviewers/workload?conference_id=1", organizer),
        ("/reviewers/workload/suggest?conference_id=1", organizer),
        ("/sponsors/?conference_id=1", None),
        ("/exhibitors/?conference_id=1", None),
        ("/registrations/me", author),
        ("/payments/me", author),
        ("/attendance/?session_id=1", volunteer),
    ]
    for path, headers in checks:
        r = client.get(path, headers=headers or {})
        assert r.status_code == 200, f"{path}: {r.status_code} {r.text}"

    # Authors retain self-service registration while volunteers manage attendance.
    r = client.post("/registrations/", headers=author, json={"conference_id": 1, "category": "student"})
    assert r.status_code == 400

    r = client.post("/attendance/mark", headers=volunteer, json={"user_id": 1, "session_id": 1, "attended": True})
    assert r.status_code == 201, r.text

    # Sponsor/exhibitor management rejects blank names before creating a record.
    r = client.post("/sponsors/", headers=organizer, json={"conference_id": 1, "name": "   ", "tier": "gold"})
    assert r.status_code == 400, r.text

    r = client.post("/exhibitors/", headers=organizer, json={"conference_id": 1, "name": "   "})
    assert r.status_code == 400, r.text

    # Forecast configuration is available to volunteers and reflected immediately.
    r = client.post("/resources/forecast/config?conference_id=1", headers=volunteer, json={"attendance_rate_percent": 80})
    assert r.status_code == 200, r.text
    r = client.get("/resources/forecast?conference_id=1", headers=volunteer)
    assert r.status_code == 200 and r.json()["attendance_rate_percent"] == 80, r.text

    # Leave the documented volunteer demo login exactly as it was found.
    restored = client.patch(
        "/auth/profile",
        headers=updated_volunteer,
        json={"name": "Demo Volunteer", "email": "volunteer@demo.com", "password": "demo123"},
    )
    assert restored.status_code == 200, restored.text

    print("ALL PROTOTYPE SMOKE TESTS PASSED")

def test_prototype_smoke():
    run()