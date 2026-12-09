---
id: n_cs5yiu
type: idea
title: Comment on the web app from a phone over Tailscale
topic: comments
page: Feedback
screen: p_5w2qbp
feature: Devices on Tailscale
altitude: 2
links: [n_h5ndaw]
status: settled
created: 2026-12-01
built: 2026-12-01
summary: "Built and tried with your iPhone over Tailscale: ask, allow, comment, remove. Not committed yet."
---
A colleague reaches his Mac from a distance with Tailscale, and wants to open the product on his phone that way and leave comments with the web button. Today grndwrk refuses it on purpose: the map and the --app proxy listen on 127.0.0.1 only, the proxy answers only localhost names, and the button runs and sends only from local development addresses (localhost, *.test, *.localhost). The phone packages already work over Tailscale with the Mac's 100.x address typed in (n_h5ndaw); the MagicDNS name (*.ts.net) is refused.

A Tailscale network is private and every device on it is signed in, so it is a far smaller audience than the Wi-Fi. It is still more than this Mac: whoever shares the tailnet, and any device on it.

## Thread

**Claude asks** · 2026-12-01
How should the web side open up to Tailscale?

Options:
- A flag, such as --tailscale: the --app proxy also listens on this Mac's Tailscale address only (100.64.0.0/10), answers that address and the Mac's *.ts.net name, and the button runs there; the map itself stays on 127.0.0.1. The first comment from a new device asks in the map, as a new site does today (recommended)
- The same, without asking in the map: anyone on the tailnet may comment
- Leave it closed: away from the Mac, colleagues use the relay or the team's store
