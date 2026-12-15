# Licensing review / Verifica delle licenze

Date: 2026-12-14. This is a preliminary engineering review, not legal clearance.

## Provenance

- Upstream: https://github.com/MaviLabArt/BoltCanvas
- Upstream LICENSE commit: https://github.com/MaviLabArt/BoltCanvas/commit/c06ae2d22283c181c14f6d1550ac557f235c40d8
- Upstream LICENSE blob: f288702d2fa16d3cdf0035b15a9fcbc552cd88e7
- Bancarella reviewed base: 65b75c50189486397f14abe9cf50f8f6d29789fd
- Common ancestor reported by GitHub: f9d301809665bc254a503fdbd0da4daf97ead1d6
- Preserve Git history and all existing copyright and attribution notices.
- The upstream license was added after the repositories diverged. Confirm with the upstream maintainer that the GPLv3 grant covers the inherited revision and any upstream contributions no longer present in the current tree. Check third-party contributions and assets separately. Do not treat the license as retroactive authorization of past distributions.

## Dependency inventory

Read-only review of the declared license metadata in the two npm lockfiles for the unified Studio candidate, including OpenSeadragon 6.1.1. Its BSD-3-Clause notice is copied verbatim to client/public/OpenSeadragon-LICENSE.txt and included by Vite. Counts include development and platform-specific optional entries, not just shipped dependencies.

| Declared license | Client | Server |
| --- | ---: | ---: |
| MIT | 206 | 229 |
| MIT-0 | 2 | 1 |
| 0BSD | 2 | 1 |
| Apache-2.0 | 4 | 15 |
| ISC | 7 | 8 |
| BSD-2-Clause | 2 | 1 |
| BSD-3-Clause | 4 | 2 |
| MPL-2.0 | 24 | 12 |
| BlueOak-1.0.0 | 1 | 0 |
| CC0-1.0 | 1 | 0 |
| Unlicense | 1 | 2 |
| LGPL-3.0-or-later | 0 | 10 |
| Apache-2.0 AND LGPL-3.0-or-later AND MIT | 0 | 1 |
| Apache-2.0 AND LGPL-3.0-or-later | 0 | 3 |
| (MIT OR EUPL-1.1+) | 0 | 1 |
| Missing license metadata | 0 | 0 |
| Total non-root entries | 254 | 286 |

No obvious incompatible declaration identified in the preliminary inventory. This is not a complete compatibility audit: verify actual license files, copyright notices, bundled/native/transitive components and source availability. In particular:

- lightningcss: MPL-2.0, check secondary-license eligibility and applicable file-level obligations.
- sharp/libvips and native distributions: check LGPL obligations, corresponding library source, notices and replacement/relinking requirements for each distribution.
- lru-cache: BlueOak-1.0.0, verify exact terms.
- @zone-eu/mailsplit: dual license declaration, verify MIT option and notices.
- Preserve Apache NOTICE files where required and all applicable third-party attribution.

## Release gate / Prima della distribuzione

- [ ] Confirm scope of the upstream grant and contributor rights.
- [ ] Audit repository assets, copied files and individual copyright notices.
- [ ] Verify prominent modification and date notices under GPLv3 section 5.
- [ ] Review actual dependency license files and build a distribution-specific third-party notices inventory.
- [ ] Provide the applicable corresponding source, build/install scripts and license notices for distributed builds (including browser-delivered covered JavaScript); evaluate installation information obligations where applicable.
- [ ] Keep customer data, merchant artwork, private configuration and credentials outside distributed source and binaries.
- [ ] For future macOS, Windows, Linux, Docker, Umbrel and StartOS packages, repeat the review for the actual shipped artifacts and their bundled dependencies.
- [ ] Before GitHub fork detachment, preserve and verify branches, tags, releases, issues, pull requests, settings, and URLs. Do not delete/recreate the repository.

References checked 2026-12-14:
- GNU GPL v3 (2007-06-29): https://www.gnu.org/licenses/gpl-3.0.html (the upstream copy was read directly).
- GitHub fork detachment guidance: https://docs.github.com/en/pull-requests/how-tos/work-with-forks/detaching-a-fork

This review does not grant rights on behalf of third parties. No software release or repository detachment is authorized by this document.
