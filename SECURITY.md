# Security

Do not post credentials, exploit-ready private details, databases or raw logs in public issues. Use private vulnerability reporting if enabled; otherwise request a private reporting channel in a minimal issue without sensitive details.

Ad-hoc signing does not identify a verified developer, and this build is not notarized. Use official release artifacts and compare the SHA-256 checksum. Never disable system security globally to run Moonflower.

Scans are point-in-time evidence, not a guarantee against vulnerabilities. Enable optional network services only when needed. Treat metadata, lyrics, extensions and remote content as untrusted input.

The desktop app generates a private API access key for each process. General library/settings HTTP routes require that key; paired phones use their separately authenticated device routes. An explicit `MOONFLOWER_API_KEY` can override the generated key. Do not share it or expose the embedded HTTP server to the internet.
