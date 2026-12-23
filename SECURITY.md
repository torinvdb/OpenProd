# Security

Report a vulnerability in private through [GitHub](https://github.com/torinvdb/OpenProd/security/advisories/new). Please do not open a public issue. Fixes go into the newest release only.

- Every pull request, every release and a weekly run check all packages against known vulnerabilities with [Grype](https://github.com/anchore/grype).
- A finding that does not affect OpenProd is explained in [the VEX file](.github/openprod.openvex.json). Any other finding at medium or above stops a release.
- Releases are signed and come with a list of their contents. See [how to check a download](docs/install.md#check-a-download).
