# Multi-location clinic website with appointment enquiries

A Flask + SQLite site for a **fictional** three-branch clinic group (Adajan, Vesu, Alkapuri). All names, hours and services are sample content; replace them in `seed.py`.

- Branch and service pages, with opening status calculated in Indian time (IST).
- Appointment **enquiry** form: validates the mobile number, checks the service is offered at the chosen branch (also on the server), honeypot, CSRF and a rate limit. It requests a call back; it does not book a slot.
- Admin page (password): status filter, search, CSV export.
- Sitemap and robots; no medical claims or outcomes are made.

Run: `pip install -r requirements.txt`, set `ADMIN_PASSWORD` (10+ characters) and `SECRET_KEY` (24+), then `python app.py`.
Tests: `python -W ignore -m unittest discover -s tests` (27 tests); `node tests/ui.test.js` with jsdom (5 checks).
Email sending is optional and untested against a real mail server.
