# Finanzen

Persönliches Finanz-Dashboard. Dieses Repo enthält nur die App. **Hier gehören keine Zahlen, Kundennamen oder Schlüssel hinein.**

Die Daten liegen in einem separaten, privaten Repo:

| Datei | Inhalt | Wer schreibt |
|---|---|---|
| `erp.json` | Bankbuchungen, Rechnungen, Offerten, Preise | wird bei jeder Aktualisierung ersetzt |
| `eigenes.json` | eigene Buchungen, Jahresziel, Stunden, Planer, Ansicht | das Dashboard |

## Gerät verbinden

1. Auf GitHub einen Fine-grained Token erstellen: nur das private Daten-Repo auswählen, Berechtigung «Contents: Read and write», mit Ablaufdatum.
2. Dashboard öffnen, Token einfügen und ein Passwort wählen.

Der Token bleibt auf dem Gerät und wird mit dem Passwort verschlüsselt. Nach 30 Minuten ohne Eingabe sperrt sich das Dashboard. Gerät verloren: Token auf GitHub löschen.

Diagramme: [D3](https://d3js.org), Lizenz in `d3-LICENSE.txt`.
Schrift: Ubuntu, Lizenz in `ubuntu-LICENSE.txt`.
