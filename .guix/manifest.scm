;; .guix/manifest.scm — toolchain for the gates.
;;
;; Every entry is declared here: node from Guix, pnpm from the pinned package
;; beside this file (the channel ships neither pnpm nor corepack), TLS roots
;; for the registry. A gate that needs a tool not listed here is a manifest
;; change, not a network fetch at run time.

(add-to-load-path (dirname (canonicalize-path (current-filename))))
(use-modules (pnpm))

(packages->manifest
 (list (@ (gnu packages bash) bash)

        (@ (my-pkgs pnpm) pnpm-11)       (@ (gnu packages base) coreutils)
       (@ (gnu packages node) node-lts)
       (@ (gnu packages nss) nss-certs)
       pnpm))
