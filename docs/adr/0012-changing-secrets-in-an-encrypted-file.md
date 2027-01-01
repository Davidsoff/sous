# Secrets that change live in an encrypted file outside the recipe repository

Picnic gives a session key at sign-in and can replace it in a later response. Sous must thus write this secret. Sous keeps it in an encrypted file on its private volume, outside the recipe repository. The encryption key comes from the configuration of the operator. This file is an exception to ADR 0001. It holds only the connection with Picnic: if the file is lost, a user connects Picnic again, and no other data is gone.

The file also holds the end of the one-hour wait after a block. Sous must know this time after a restart, because a request during a block can make the block longer.

## Considered Options

- **The recipe repository.** The git history keeps each secret, also after a delete, and each clone gets a copy.
- **A Kubernetes secret.** Sous mounts it read-only, so Sous cannot store a new session key.
- **A file without encryption.** A backup of the volume then shows the session key.

## Consequences

The encryption does not protect against a person who controls the running Sous, because Sous must read both the file and the key.
