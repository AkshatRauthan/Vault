# Users module

**Prefix:** `/api/v1/users`  
**Purpose:** public tag-availability checks and edits to the signed-in user's display name.

A user record returned by this module has the `PublicUser` shape shown in the [Auth reference](./Vault.auth.md#publicuser-response-shape). Password hashes are never exposed.

## Endpoint summary

| Method  | Path                     | Access         | Success |
| ------- | ------------------------ | -------------- | ------- |
| `GET`   | `/tag-availability?tag=` | Public         | `200`   |
| `PATCH` | `/me`                    | Session + CSRF | `200`   |

## `GET /tag-availability`

Checks whether a user tag is currently available. This is a convenience check for a registration form; it does not reserve the tag. Registration's unique database index remains authoritative, so another user may claim the value before registration completes.

Example:

```http
GET /api/v1/users/tag-availability?tag=free_tag_01
```

`tag` is required, trimmed and lowercased, and must:

- contain 3–20 characters;
- start with a lowercase letter;
- contain only lowercase letters, digits or underscores;
- not be a reserved name.

`200 OK`:

```json
{ "available": true }
```

For an existing tag:

```json
{ "available": false }
```

Reserved values include `admin`, `administrator`, `root`, `system`, `support`, `help`, `security`, `staff`, `mod`, `moderator`, `official`, `vault`, `api`, `auth`, `login`, `logout`, `register`, `signup`, `signin`, `me`, `user`, `users`, `null`, `undefined`, `info`, `contact`, `billing`, `www`, `mail` and `noreply`.

Errors: `400` invalid tag format or reserved tag. Example message: `tag: This tag is reserved`.

## `PATCH /me`

Updates only the current user's display name. Requires the session cookie and `X-CSRF-Token`.

Request:

```json
{ "name": "Test User Updated" }
```

`name` is required, trimmed and must contain 1–100 characters. `tag` and `email` are immutable/not editable through the current API.

`200 OK`:

```json
{
    "user": {
        "userId": "0192f5b0-7c21-7abc-8def-0123456789ab",
        "email": "test.user@example.com",
        "tag": "test_user",
        "name": "Test User Updated",
        "isVerified": false,
        "createdAt": "2026-12-04T00:00:00.000Z"
    }
}
```

Errors: `400` validation, `401 Authentication required`, `403 Invalid CSRF token`, `404 User not found`.

## Example cases

| Request input                                     | Expected outcome              |
| ------------------------------------------------- | ----------------------------- |
| `tag=free_tag_01` not in use                      | `200 { "available": true }`   |
| `tag=test_user` already in use                    | `200 { "available": false }`  |
| `tag=admin`                                       | `400`, reserved tag           |
| `tag=ab`                                          | `400`, too short              |
| `PATCH /me` with `{ "name": "  Updated Name  " }` | `200`; stored name is trimmed |
| `PATCH /me` with `{ "name": " " }`                | `400` validation error        |

## Postman usage

The **Users** folder has requests for an existing tag, a free tag, a reserved tag and updating the current profile. Run **Auth → Login** first for `PATCH /users/me`.

---

## Custom Avatar Endpoints

- **`POST /api/v1/users/me/avatar`** (Session + CSRF): Upload a custom PNG, JPEG, or WebP avatar (`multipart/form-data`, field name `file`, max 2 MB).
- **`DELETE /api/v1/users/me/avatar`** (Session + CSRF): Remove the current user's custom avatar.
- **`GET /api/v1/users/:userId/avatar`** (Public): Fetch a user's stored avatar image with `Cache-Control: public, max-age=3600`.
