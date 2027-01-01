# Third-Party Notices

The Wumbu Source-Available License applies only to original Wumbu material
owned by its copyright holder. It does not replace or limit the licenses of
third-party components. Preserve the license and attribution files shipped
with each component when redistributing Wumbu.

## Electron and Chromium

Wumbu uses the Castlabs Electron for Content Security (ECS) v46 alpha build,
which is based on Electron and includes Chromium and other third-party
components. Electron is MIT-licensed; Chromium and bundled components have
their own licenses and attributions. Retain and make available the upstream
`LICENSE` and `LICENSES.chromium.html` files supplied with the Electron
runtime. ECS source and release terms are available at
<https://github.com/castlabs/electron-releases>.

The Widevine CDM is not bundled by Wumbu. When the user enables Widevine,
Castlabs ECS retrieves and updates the CDM through Google's component updater.
The CDM and any resulting playback remain subject to Google's terms, the
streaming provider's license policy, platform limitations, and VMP signing
requirements. Linux does not support VMP.

## Runtime npm dependencies

The package names, versions, and license identifiers below are from
`SafariChromium/SafariChromium/package-lock.json`. The corresponding upstream
package license files remain authoritative; preserve them with the packaged
dependencies when redistributing Wumbu.

| Package | Version | License |
|---|---:|---|
| `argparse` | 2.0.1 | Python-2.0 |
| `debug` | 4.4.3 | MIT |
| `electron-chrome-extensions` | 4.10.0 | MIT |
| `electron-updater` | 6.8.11 | MIT |
| `builder-util-runtime` (electron-updater dependency) | 9.7.0 | MIT |
| `fs-extra` (electron-updater dependency) | 10.1.0 | MIT |
| `jsonfile` (electron-updater dependency) | 6.2.1 | MIT |
| `semver` (electron-updater dependency) | 7.7.4 | ISC |
| `universalify` (electron-updater dependency) | 2.0.1 | MIT |
| `graceful-fs` | 4.2.11 | ISC |
| `js-yaml` | 4.3.2 | MIT |
| `lazy-val` | 1.0.5 | MIT |
| `lodash.escaperegexp` | 4.1.2 | MIT |
| `lodash.isequal` | 4.5.0 | MIT |
| `ms` | 2.1.3 | MIT |
| `pend` | 1.2.0 | MIT |
| `sax` | 1.6.1 | BlueOak-1.0.0 |
| `tiny-typed-emitter` | 2.1.0 | MIT |
| `yauzl` | 3.4.0 | MIT |

## Source-only extension tree

`SafariChromium/SafariChromium/extensions/ublock0/` is excluded from the
current electron-builder application package. It remains in the source
repository under the GNU GPL version 3 license, with additional component
licenses in its nested `LICENSE` files. Those terms apply to that tree and its
components separately.

## Resource with unverified provenance

The repository currently packages `26.3-wasm.html` as an extra resource, but
the checkout does not identify its copyright holder or license. It is not
Covered Material under the Wumbu license. Verify that distribution is
authorized and add the correct attribution/license before distributing a
future release; this notice is not a grant of rights to that file.
