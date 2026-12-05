# ADR 0014: The images and the Fargate tasks use ARM64

- Status: Accepted
- Date: 5 December 2026

## Context

The app runs on AWS Fargate, which offers two processor architectures: x86 and ARM64 (AWS Graviton). An image runs only on the architecture it was built for. Images are built on an Apple silicon Mac, whose processor is ARM64.

In `eu-west-2`, Fargate on ARM64 costs about 20% less per vCPU-hour and per GB-hour than on x86 (AWS Price List API, `AmazonECS` offer file for `eu-west-2`, 5 December 2026).

## Options

### A. ARM64

- For: about 20% cheaper on Fargate. `docker build` on the Mac produces ARM64 images natively, with no emulation.
- Against: building on an x86 machine, such as a standard GitHub Actions runner, would need emulation or an ARM runner.

### B. x86

- For: the default architecture of most build machines.
- Against: the full x86 price, and every build on the Mac runs under emulation (`--platform linux/amd64`), which is slower.

## Decision

Option A.

- The images are built for `linux/arm64`.
- The ECS task definitions, for the app and for the migration task, declare the `ARM64` CPU architecture and the `LINUX` operating system family.

## Consequences

- A task definition that leaves out the architecture defaults to x86, and an ARM64 image then stops at start with `exec format error`.
- Every base image in the `Dockerfile` must publish an ARM64 variant.
- If deployments later move to GitHub Actions, the workflow must build ARM64 images.
