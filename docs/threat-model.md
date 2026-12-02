# Threat model

What Tirai protects: the content of a household's meter readings, and the integrity of the record of which meter
reported what and who was let in.

| Who | What they can do | What stops them |
| --- | --- | --- |
| Anyone reading the chain or the envelope store | Read hashes, meter ids, days, grants, and envelope bytes | The envelope is sealed with ML-KEM-1024 + X25519 to the utility's registered key; without the utility's seed it does not open (`NOT_A_RECIPIENT`) |
| Someone who records envelopes today and has a quantum computer later | Break X25519 | The ML-KEM-1024 half still holds: the hybrid envelope stays closed while either half holds |
| The relay | Refuse to relay, see timing, swap or edit an envelope | It cannot read; a swapped or edited envelope fails the meter's ML-DSA-87 signature in the relay, in `commit` and in the utility console, and an edited envelope fails its own authentication (`DECRYPTION_FAILED`) |
| An attacker replaying a meter's signed day | Send the same signature again, or an older day | `commit` only accepts days after the meter's last day and not in the future |
| A fake utility key slipped in between | Make the meter seal to an attacker's key | The recipient card must verify against both of the utility's signing keys registered on chain, and the ML-KEM key must equal the one in the registry |
| A fake meter | Commit readings for a home | `commit` needs a meter the utility enrolled with its ML-DSA-87 signature, read through `pqcKeyStatus` |
| The meter, or anyone with its key | Grant an auditor access | `grant` and `revoke` need the household key, a different key bound at enrolment |
| A household signing for one auditor | Have the grant used for another auditor, other days or a later expiry | Every field is in the signed message, with a per-meter counter, the chain id and the ledger address |
| An auditor without a post-quantum key | Receive a grant | `grant` refuses accounts without a possession-proven ML-DSA-87 key |
| A future break of secp256k1 | Take over the utility's account | Every transaction from the account also needs its ML-DSA-87 signature (QoreChain hybrid accounts) |

Out of scope, and said in the README's Limits: the demo publishes the utility's and the auditor's decryption seeds;
meter keys live in browser storage; consent cannot be taken back once an auditor has opened a day; the relay can
refuse service.
