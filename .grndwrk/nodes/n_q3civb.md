---
id: n_q3civb
type: decision
title: A release is tagged only once GitHub CI passes on the branch, on Windows too
topic: security
page: Product
altitude: 2
links: [n_dcu0g3]
status: settled
created: 2026-12-11
---
Decided on 2026-12-11, releasing 0.7.0: you asked to check that GitHub CI goes through. The branch is pushed first and tagged only when Test (macOS and Windows) and Android pass; then main and the tag's runs are watched too, and a failure on a service's side (npm's transparency log, a Gradle download) is run again, not ignored. 0.6.0 and 0.7.0 both had tests that failed only on Windows.
