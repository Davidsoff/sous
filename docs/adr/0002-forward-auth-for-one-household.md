# Sign-in through a forward-auth proxy, for one household

Sous has no accounts, no passwords and no sign-in page. Authelia, or a different forward-auth proxy, signs the user in. Sous reads the user from the `Remote-*` headers. If `AUTH_TRUSTED_PROXIES` is set, Sous trusts the headers only from those addresses. If it is not set, Sous trusts the headers from any address and logs a warning at start. Always set it in production. One Sous serves one household and one recipe repository. The name and the email from the headers become the commit author (ADR 0004).
