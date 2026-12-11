WASEEM PDF STUDIO - FREE HOSTING DEPLOYMENT CANDIDATE
====================================================
This package retains the existing tools, Advanced PDF Editor and Pointer / Move.
It is NOT a direct-upload ZIP for Cloudflare Pages. It includes the Python API,
website assets, a Dockerfile, and a Render deployment blueprint. The existing
Cloudflare production site is unchanged. No live hosting has been performed.

OWNER SETUP (only the owner needs to do this; visitors need no installation)
1. Keep your existing Cloudflare project online. Extract the ZIP into a folder.
2. Create a PRIVATE repository on GitHub. Upload the extracted contents,
   including Dockerfile, render.yaml, website.py, requirements.txt, server/ and
   site/ with their directory structures intact. Do not upload PDFs or passwords.
3. Open https://dashboard.render.com/ and choose New > Blueprint. Connect that
   repository, choose the Free instance, and provide WASEEM_PREVIEW_PASSWORD
   with at least 16 characters. Alternatively create a Web Service, choose
   Docker and Free, add that same environment variable, and deploy.
4. Open the URL Render actually assigns. For the private preview, use username
   preview and the password you entered. Test an ordinary authorized digital
   English PDF: select, edit, delete, add, drag, undo, redo and download. Do not
   use official IDs, exam slips or sensitive documents for tests.
5. Before any public release: review security, hosting/privacy practices,
   and licensing for all included components. PyMuPDF is AGPLv3 or commercial.
   The no-license-fee option requires AGPL compliance, including offering
   corresponding source to network users. Confirm you have the right and
   willingness to publish the applicable source; this ZIP does not assert
   that the website owner has already licensed their original code. Preserve
   third-party notices and provide the complete corresponding source and build
   instructions, including dependencies as required. If you choose commercial
   licensing, obtain it and adapt the public-mode gate appropriately.
6. ONLY after those conditions and functional/security testing are satisfied:
   make the corresponding source available under the required terms; set
   WASEEM_LICENSE_ACCEPTED=AGPL-3.0, WASEEM_SOURCE_URL to its actual HTTPS URL,
   and WASEEM_PUBLIC=1 on Render. Redeploy. Public mode does not require a
   visitor password. The site displays a source link and privacy notice.
7. After successful hosted tests, add a link to the verified hosted editor
   on the existing Cloudflare site. Keep the current domain and SEO URLs.
   Do not upload this full ZIP to Cloudflare; Python won't run there.

FREE HOSTING LIMITS
Render free web service may sleep after 15 minutes of inactivity; startup may
be slow and quotas/suspensions apply. See https://render.com/docs/free.
Hosted editor: 10 MB input, 100 pages, 35 API requests per minute shared by the
single worker. The application processes PDFs in memory and does not intentionally
save them to disk. No claim about the host's logging/retention is made. Other
browser tools retain their behavior. Do not upload confidential documents.
Free service is not unlimited or guaranteed always available.

CURRENT SCOPE AND TESTING
Ordinary horizontal English text only, standard fonts; scanned/Urdu native
editing, custom-font fidelity and true CDR conversion remain unsupported.
CDR macro and original browser tools retained. No 99% accuracy claim.
11 engine tests, 8 site/API integration tests, 4 hosting tests and JS syntax
checks pass in the local environment. Run python server/test_editor.py,
python test_website.py, and python test_hosting.py. Docker build, live hosting,
full browser interaction and production load/security testing are unverified.
PyMuPDF license: https://pymupdf.io/licensing ; license text included.
