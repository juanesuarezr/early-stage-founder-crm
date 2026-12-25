# Security

Early Stage Founder CRM is designed to run **locally** for one person. Its defaults: it listens on `127.0.0.1` only, the password and API key live in a git-ignored `.env`, and the database is a local folder.

If you deploy it publicly: use HTTPS, a long random `CRM_PASSWORD`, and keep `CRM_API_KEY` secret (it can read and change almost everything).

**Reporting a vulnerability:** please open a private security advisory on the repository (Security → Report a vulnerability) instead of a public issue. Include steps to reproduce. Never include real personal data in a report.
