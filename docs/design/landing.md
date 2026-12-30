# Design: public landing page

Cycle: feature. Status: approved 2026-12-30 (lead, on the owner's request and standing order).

Audit: the page was two small tiles and a three-step list. Reused: tokens, font, the due-date bar and reminder mark, the Google button, the example dates, category and ready-list names. Missing: a hero, the 1.1 and 2.0 features, questions, motion.

References: the owner's screenshots of nine finance landing pages (2026-12-30). Taken from them: one large hero panel with a product preview, a feature grid with unequal tiles, a strip that moves, questions, a closing call to action, a large wordmark in the footer.

Not taken: user counts, partner logos, testimonials, price plans (Renewly has none), stock photos, smooth-scroll and 3D libraries.

Problem and task: a visitor has to understand what Renewly does and sign in.

Structure: header (anchors, language, sign in); hero with sign-in and preview; strip of things to track; four facts; features; how it works; what Renewly does not do; questions; closing call; footer.

Wireframe:

    [ logo        features how questions    FR  (Sign in) ]
    [ green: headline, intro, sign-in card | dates preview ]
    [ moving strip of things to track                      ]
    [ $0 | 0 bank links | EN FR | 12 months                ]
    [ reminders (7)            | calendar (5)              ]
    [ costs (5)                | savings (7)               ]
    [ import (6)               | offline (6)               ]
    [ 1 add          2 get reminded          3 decide      ]
    [ questions                                            ]
    [ green: closing call                                  ]
    [ RENEWLY                                              ]

States: as before (sign-in errors, deleted account, sign-in not set up, offline).

Motion (CSS only, except the pull of the closing button): headline words rise; dates draw in; background drifts; the strip and progress bar follow the scroll; sections and tiles fade up as they enter; tiles lift on hover; answers fade in. With reduced motion, or a browser without scroll timelines, everything is simply in place.

Decisions: CSS scroll timelines instead of GSAP or Lenis (no new dependency). The strip moves with the scroll, not by itself, so it needs no pause control. No counting numbers: the facts are too small to count up to.
