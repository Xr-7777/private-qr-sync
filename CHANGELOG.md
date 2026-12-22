# Changelog

## 0.2.8

- Enforce the selected host-to-device direction on one-time transfers too.
- Reject device-to-host transfer writes at the host server when the peer policy is **Host → device**.
- Add regression coverage for the hard no-upload boundary.

## 0.2.7

- Fix first-pair synchronization ignoring the intended host-to-device direction.
- Make new and incomplete peer policies default to **Host → device** instead of two-way.
- Prevent a newly paired phone or computer from uploading local notes to the host before its policy is reviewed.
- Keep explicit existing two-way and device-to-host policies unchanged.

## 0.2.6

- Fix multi-network pairing and Tailscale support.
