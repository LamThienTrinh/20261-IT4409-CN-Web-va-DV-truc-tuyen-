# IT4409 course project

- Repository: `LamThienTrinh/20261-IT4409-CN-Web-va-DV-truc-tuyen-`, working branch `main`.
- Owner: Trịnh Thiên Lam, MSSV20235359. Use the confirmed owner details in the `it4409-assignment-publisher` skill when needed.
- Apply `C:/Users/Dang/.codex/skills/it4409-assignment-publisher/SKILL.md` for course assignments. The user explicitly requested this skill and asked not to use `lab-assignment` for this project task.

## Established publishing workflow

- The existing hosting project is **Vercel**, connected to this GitHub repository. Earlier Assignment06 publishes used commits `c61f562`, `1a58253` and `6112c6b`, pushed to `main`; Vercel deployed them automatically.
- Production website: `https://www.lamthientrinh256.id.vn/`. The project also has a Vercel-generated domain recorded in Assignment01.
- Existing site configuration: repository root `./`, framework Other, static output `public/`.
- Keep using this hosting project and domain for new assignments. Inspect the actual settings before changing them. Do not require a separate Render/Railway account when the existing Vercel deployment can handle the work.
- When the user requests publication, carry through the requested commit/push, follow deployment status and verify the actual production URLs. Do not call localhost output published.

## Assignment08

- Frontend: `public/bai-tap/assignment-08/app/`; overview at `public/bai-tap/assignment-08/`.
- Backend: `assignment-08/backend/`, Express/Mongoose, API `/api/v1`.
- Database: MongoDB Atlas, database `it4409_rbac`. Private URI in root `atlas-credentials.env`; local app config in `assignment-08/backend/.env`. Never commit or print their secrets.
- Online backend should use Vercel Functions with MongoDB connections cached between requests. Keep secrets in Vercel environment variables.
- Group 14 was confirmed and four real group accounts were added online on 07/12/2026: user-manager, auditor, member, member. Full roster and private credentials remain in ignored docs; 17 non-deleted users now exist. Preserve the teacher demo accounts and their passwords.
- Reports are DOCX based on `ass8/Ex3-RBAC-MaSV-HoTenSV.docx`. Final local deliverables are in `ass8/submission/`; public download copies are in the assignment's `files/` directory.
- User will capture all images: keep S00–S19 placeholders with concrete capture/insertion instructions. User subsequently requested filled analysis, lessons and a 9/10 self-assessment; these are filled using project evidence. Journal hours are explicitly estimates. Signature and unconfirmed class/instructor/submission-date fields remain for the user.
- The private final report ends in `_BanNop.docx` and contains the four teacher demo passwords. Never commit or publish it. The `_CongKhai.docx` version hides passwords and group IDs/emails and supplies the public canonical download. Preserve the original template and older user-open documents.
- Role attribution confirmed by the user: the user is PM and responsible for system structure and API/endpoint design under the assignment specification; Codex supports implementation as a developer. Disclose AI coding, debugging and automated testing; distinguish AI implementation proposals from the user's design responsibilities. The user requested this role description, superseding the earlier request to leave all AI disclosure blank. Later clarification: omit assignment of report-writing authorship; do not claim sole human authorship.
- Combined private submission/deployment guide: `docs/HUONG-DAN-NOP-ASSIGNMENT-08.md`. Keep `docs/`, `ass8/`, env files and dependencies out of Git.
- Use “Em” for report first-person prose; retain literal product labels. Attribute Atlas–Vercel configuration and secret management responsibilities to the user; Codex supports adapter/integration code and automated verification. Do not assign report-writing authorship.

## Verification

- API scenarios and Postman collection: `assignment-08/tests/`. Required T01–T24 and supporting checks use disposable test identities and clean up only those identities.
- Run meaningful checks against the deployed API after publication. Keep local and online results distinct; do not write online claims from local measurements.
- Assignment08 was verified online on 06/12/2026: T01–T24 passed, Node61/61 requests, Newman61/61 assertions, Edge desktop/mobile17/17 checks with no page errors. Sanitized evidence is in `assignment-08/tests/results/online-*.json`; rerun after functional code changes.
- Vercel Production secrets are configured. The owner explicitly approved Atlas `0.0.0.0/0` for this deployment's dynamic IPs; do not ask again for the same access entry. Keep database authentication required.
- Render and inspect every final DOCX page after report changes. Preserve the source template.
