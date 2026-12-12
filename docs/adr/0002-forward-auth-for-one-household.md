# Sign-in through a forward-auth proxy, for one household

Sous has no accounts, no passwords and no sign-in page. Authelia, or a different forward-auth proxy, signs the user in. Sous reads the user from the `Remote-*` headers, and it trusts them only from the addresses in `AUTH_TRUSTED_PROXIES`. One Sous serves one household and one recipe repository. The name and the email from the headers become the commit author (ADR 0004).
