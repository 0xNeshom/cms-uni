"""Run against a disposable CMS database with an existing administrator."""
import http.cookiejar
import json
import os
import urllib.error
import urllib.request
from uuid import uuid4


BASE = os.environ.get("CMS_TEST_URL", "http://localhost:3000").rstrip("/")
SUFFIX = uuid4().hex[:12]


class Client:
    def __init__(self):
        self.opener = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )

    def call(self, path, method="GET", data=None, expected=200, csrf=True):
        headers = {}
        if method != "GET" and csrf:
            headers["X-CSRF-TOKEN"] = self.call("/auth/csrf")["token"]
        if data is not None:
            headers["Content-Type"] = "application/json"
        req = urllib.request.Request(
            BASE + "/api" + path,
            json.dumps(data).encode() if data is not None else None,
            headers,
            method=method,
        )
        try:
            response = self.opener.open(req, timeout=15)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            body = response.read()
            statuses = expected if isinstance(expected, tuple) else (expected,)
            assert response.status in statuses, (method, path, response.status, body)
            return json.loads(body) if body and "json" in response.headers.get("Content-Type", "") else None


def main():
    visitor, author, other, admin = (Client() for _ in range(4))

    def register(client, name):
        data = {"fullName": name, "email": f"{name.lower()}-{SUFFIX}@example.test",
                "password": f"Demo-only-{SUFFIX}!"}
        client.call("/auth/register", "POST", data, expected=(200, 201, 204))
        client.call("/auth/login", "POST", data, expected=(200, 204))
        assert "Author" in client.call("/auth/me")["roles"]

    register(author, "Author")
    register(other, "Other")
    admin.call("/auth/login", "POST", {"email": os.environ["CMS_TEST_ADMIN_EMAIL"],
               "password": os.environ["CMS_TEST_ADMIN_PASSWORD"]}, expected=(200, 204))
    assert "Admin" in admin.call("/auth/me")["roles"]

    tag = {"name": f"Tag {SUFFIX}"}
    tag_id = admin.call("/admin/tags", "POST", tag)["id"]
    admin.call(f"/admin/tags/{tag_id}", "PUT", {"name": f"Updated {SUFFIX}"}, expected=204)
    assert any(row["id"] == tag_id and row["name"] == f"Updated {SUFFIX}" for row in visitor.call("/tags"))

    category_path = "/admin/categories"
    category = {"name": f"Smoke {SUFFIX}", "slug": f"smoke-{SUFFIX}"}
    author.call(category_path, "POST", category, expected=403)
    category_id = admin.call(category_path, "POST", category, expected=(200, 201))["id"]
    admin.call(f"{category_path}/{category_id}", "PUT",
               {**category, "name": f"Renamed {SUFFIX}"}, expected=(200, 204))
    assert any(row["id"] == category_id and row["name"] == f"Renamed {SUFFIX}"
               for row in visitor.call("/categories"))

    slug = f"smoke-{SUFFIX}"
    payload = {"title": f"Fieldnotes {SUFFIX}", "slug": slug,
               "body": f"Searchable demo body {SUFFIX}", "contentType": "article",
               "categoryIds": [category_id], "tagIds": [tag_id]}
    author.call("/workspace/contents", "POST", payload, expected=(400, 403), csrf=False)
    draft = author.call("/workspace/contents", "POST", payload, expected=(200, 201))
    item = f"/workspace/contents/{draft['id']}"
    other.call(item, expected=(403, 404))
    other.call(item, "PUT", payload, expected=(403, 404))
    other.call(item, "DELETE", expected=(403, 404))
    author.call(item + "/publish", "POST", expected=403)
    visitor.call(f"/contents/{slug}", expected=404)

    admin.call(item + "/publish", "POST", expected=(200, 204))
    published = visitor.call(f"/contents/{slug}")
    assert published["categoryIds"] == [category_id] and published["tagIds"] == [tag_id]
    assert visitor.call(f"/contents/id/{draft['id']}")["slug"] == slug
    assert any(row["slug"] == slug for row in visitor.call(f"/contents?categoryId={category_id}"))
    assert any(row["slug"] == slug for row in visitor.call(f"/contents?q={SUFFIX}"))
    admin.call(item + "/unpublish", "POST", expected=(200, 204))
    visitor.call(f"/contents/{slug}", expected=404)
    assert not any(row["slug"] == slug for row in visitor.call(f"/contents?q={SUFFIX}"))

    other_id = other.call("/auth/me")["id"]
    admin.call(f"/admin/users/{other_id}/roles", "PUT", {"roles": ["Admin"]}, expected=204)
    assert "Admin" in other.call("/auth/me")["roles"]
    other.call("/admin/users")
    admin.call(f"/admin/users/{other_id}/roles", "PUT", {"roles": ["Author"]}, expected=204)
    other.call("/admin/users", expected=403)
    admin.call(f"{category_path}/{category_id}", "DELETE", expected=204)

    admin.call(f"/admin/tags/{tag_id}", "DELETE", expected=204)
    assert admin.call(item)["tagIds"] == []
    permission = {"name": f"content.demo_{SUFFIX}", "description": "Smoke test permission"}
    permission_id = admin.call("/admin/permissions", "POST", permission)["id"]
    permission["description"] = "Updated smoke test permission"
    admin.call(f"/admin/permissions/{permission_id}", "PUT", permission, expected=204)
    assert any(row["id"] == permission_id and row["description"] == permission["description"]
               for row in admin.call("/admin/permissions"))
    role_name = f"Publisher {SUFFIX}"
    role = {"name": role_name, "permissions": ["content.publish", "content.create", permission["name"]]}
    role_id = admin.call("/admin/roles", "POST", role)["id"]
    member = {"fullName": "Provisioned user", "email": f"provisioned-{SUFFIX}@example.test",
              "password": f"Demo-only-{SUFFIX}!"}
    member_id = admin.call("/admin/users", "POST", member)["id"]
    admin.call(f"/admin/users/{member_id}", "PUT",
               {**member, "fullName": "Updated user", "isActive": True, "roles": [role_name]}, expected=204)
    provisioned = Client()
    provisioned.call("/auth/login", "POST", member)
    session = provisioned.call("/auth/me")
    assert session["fullName"] == "Updated user" and session["roles"] == [role_name]
    assert permission["name"] in session["permissions"]
    page_slug = f"page-{SUFFIX}"
    page = provisioned.call("/workspace/contents", "POST",
                            {**payload, "slug": page_slug, "contentType": "page", "categoryIds": [], "tagIds": []})
    provisioned.call(f"/workspace/contents/{page['id']}/publish", "POST", expected=204)
    assert any(row["slug"] == page_slug for row in visitor.call("/contents?type=page"))
    role["permissions"].remove("content.publish")
    admin.call(f"/admin/roles/{role_id}", "PUT", role)
    provisioned.call(f"/workspace/contents/{page['id']}/unpublish", "POST", expected=403)
    admin.call(f"/admin/users/{member_id}", "PUT", {**member, "isActive": False, "roles": ["Author"]}, expected=204)
    provisioned.call("/auth/me", expected=401)
    provisioned.call("/auth/login", "POST", member, expected=401)
    admin.call(f"/admin/roles/{role_id}", "DELETE", expected=204)
    admin.call(f"/admin/permissions/{permission_id}", "DELETE", expected=204)

    author.call("/auth/logout", "POST", expected=(200, 204))
    author.call("/workspace/contents", expected=401)
    print("PASS: CSRF, author isolation, publication permissions, published search, unpublish, categories, tags, users, custom roles and permissions, logout")


if __name__ == "__main__":
    main()
