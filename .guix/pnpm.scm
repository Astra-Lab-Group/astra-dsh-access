;;; pnpm as a Guix package, pinned by content hash.
;;;
;;; pnpm is absent from Guix at this channel commit, and corepack would fetch
;;; whatever the registry serves that day — a hole in the reproducibility
;;; contract. This package pins the artifact by sha256, so the gate toolchain
;;; is declared here like every other input.

(define-module (pnpm)
  #:use-module (guix download)
  #:use-module (guix gexp)
  #:use-module (guix packages)
  #:use-module (guix build-system copy)
  #:use-module ((guix licenses) #:prefix license:)
  #:use-module (gnu packages bash)
  #:use-module (gnu packages node))

(define-public pnpm
  (package
    (name "pnpm")
    (version "12.16.1")
    (source (origin
              (method url-fetch)
              (uri (string-append "https://registry.npmmirror.com/pnpm/-/pnpm-"
                                  version ".tgz"))
              (sha256
               (base32
                "0rdsd93ycfbckqzblmx4mvja0yb18i134vs03nlczhz1y8b2ldna"))))
    (build-system copy-build-system)
    (arguments
     (list #:install-plan
           #~'(("." "lib/node_modules/pnpm/"))
           #:phases
           #~(modify-phases %standard-phases
               (add-after 'install 'wrap-pnpm
                 (lambda* (#:key inputs outputs #:allow-other-keys)
                   (let* ((out (assoc-ref outputs "out"))
                          (node (assoc-ref inputs "node"))
                          (bash (assoc-ref inputs "bash"))
                          (entry (string-append out "/lib/node_modules/pnpm/bin/pnpm.mjs")))
                     (mkdir-p (string-append out "/bin"))
                     (call-with-output-file (string-append out "/bin/pnpm")
                       (lambda (port)
                         (display (string-append "#!" bash "/bin/bash\n"
                                                 "exec " node "/bin/node " entry
                                                 " \"$@\"\n")
                                  port)))
                     (chmod (string-append out "/bin/pnpm") #o755)))))))
    (inputs (list node-lts bash))
    (synopsis "Fast, disk space efficient package manager")
    (description "pnpm is a package manager for JavaScript projects.")
    (home-page "https://pnpm.io")
    (license license:expat)))
