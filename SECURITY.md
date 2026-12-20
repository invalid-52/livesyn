# Security and privacy

## Reporting a problem

Use [GitHub private vulnerability reporting](https://github.com/invalid-52/livesyn/security/advisories/new) to contact the maintainer about a security issue. Include the affected version, browser, impact and a minimal reproduction using synthetic data. Keep private documents, API keys, cookies and authorization headers out of reports and public issues.

## Data boundaries

- Documents, settings, custom themes and snapshots live in IndexedDB. Anyone with access to that browser profile may be able to read them. Keep downloaded backups private.
- Raw HTML is escaped. The preview uses DOMPurify, Mermaid rendering limits and KaTeX with trust disabled. Opting into remote images allows requests to external hosts.
- The AI panel shows what will be sent before the request. Confirming sends the chosen text, instructions and matching protected terms to the same-origin function and then to the configured provider. Treat suggestions as untrusted text and review each change.

## Deployment checklist

Keep provider credentials in server-only variables scoped to a trusted deployment. Never prefix a secret with `VITE_`. Use separate keys and quotas for local development. Keep untrusted pull requests secret-free.

The public AI endpoint checks request origin when available, limits JSON bodies to 128,000 bytes and applies per-instance client, concurrency and daily limits. These limits reset on cold starts and do not provide an account-wide cost cap. Configure provider-side limits and monitor usage. A shared quota store or edge rate limiting is appropriate for larger deployments.

If a key is exposed, revoke it at the provider, replace the production variable and redeploy. Investigate usage and any affected builds, logs or history. Deleting a file alone cannot invalidate a credential.
