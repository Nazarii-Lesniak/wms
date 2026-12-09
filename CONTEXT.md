---
status: Living
updated_at: "2026-12-09"
---

# Domain Context — wms

## Glossary

- Account Holder — A registered person with active credentials who may own a Custom Warehouse and hold Seat memberships across zero or more warehouses. NOT Warehouse Owner (an Account Holder with zero owned warehouses or only invited memberships does not have owner privileges).
- Active Task/Cart Banner — A persistent, non-overlapping workspace banner warning the user when they switch active roles while still holding an in-progress task or non-empty virtual cart in the current warehouse. NOT a toast notification (stays visible until the task or cart is cleared or returned to).
- Bin — A physical 5-level addressed warehouse location (`Zone -> Aisle -> Rack -> Tier -> Slot`) with an immutable unique canonical barcode address per warehouse, storage mode (`static` or `dynamic`), optional metric capacity limits, and lifecycle state (`active` / `inactive`, plus Soft Freeze). NOT a Virtual Location (virtual transit/system locations like `cart_user_<id>` or `shipped` belong to the Inventory ledger, not physical warehouse topology).
- Checker — Fixed operational role verifying picked order contents item-by-item at the packing station. NOT Packer (verifies accuracy before physical box packing, though one person may hold both roles).
- Custom Warehouse — An isolated tenant workspace created and owned by an Account Holder, subject to plan quotas (1 owned on Free tier, up to 5 Seats). NOT Sandbox Warehouse (which is a pre-seeded, resettable evaluator demo space excluded from the Free custom-warehouse cap).
- Danger Zone — An isolated destructive-action section restricted strictly to the Warehouse Owner requiring an irreversibility warning and verbatim warehouse-name confirmation before permanent deletion. NOT a soft archive (deletion atomically removes the warehouse, memberships, and Pending Invitations).
- Inventory Auditor — Fixed operational role executing blind cycle counts and short-pick recount tasks. NOT Warehouse Manager / Supervisor (counts stock blindly without approving final write-off adjustments).
- Loader / Shipper — Fixed operational role verifying expedition loading onto outbound transport and executing final stock write-off. NOT Packer (dispatches already-packed parcels).
- Packer — Fixed operational role packing verified orders into parcels, generating package labels, and moving them to expedition. NOT Loader / Shipper (prepares parcels rather than loading trucks and writing off stock).
- Pending Invitation — A single-use, expiring, copyable invite link created by a System Administrator with pre-assigned roles that reserves 1 Seat until accepted, revoked, or expired. NOT an active membership (grants zero warehouse access until redeemed).
- Picker / Storekeeper — Fixed operational role executing putaway, internal bin-to-bin moves, and snake-route outbound picking into a virtual cart. NOT Checker (picks goods from bins rather than verifying packed orders).
- Pick Sequence — A numeric ordering attribute on Bins (auto-assigned in snake-route order by default, stepped by 10 for easy mid-aisle insertion, with canonical address code as deterministic tie-breaker) that defines the physical walking path for pickers. NOT a Bin's canonical address code (two adjacent bins on a snake route may have non-alphabetical addresses).
- Receiver — Fixed operational role executing inbound ASN receiving, batch/expiry entry, quarantine flagging, and label printing. NOT Picker / Storekeeper (operates only at inbound receiving, not storage putaway or outbound picking).
- Role Switcher — A workspace control letting a member switch their active operational view and permissions within the current warehouse (all 9 operational roles for Warehouse Owner or Sandbox Warehouse; Admin-granted roles only for invited custom-warehouse members). NOT a permission grant (switching never elevates beyond currently held roles).
- Sandbox Warehouse — A separate, 1-click resettable demonstration warehouse with unrestricted Role Switcher for solo evaluation. NOT Custom Warehouse (does not consume the Account Holder's Free custom-warehouse quota).
- Seat — One occupied or reserved membership slot within a Custom Warehouse (active member or unexpired Pending Invitation), capped at 5 on the Free tier. NOT a global platform account (one Account Holder may hold Seats in multiple warehouses).
- Soft Freeze — A reversible operational hold (`is_frozen`) placed on an active Bin (manually by a Warehouse Manager / Supervisor with a mandatory Reason Code, or automatically on a `short-pick` discrepancy) that blocks new outbound allocations and new putaway suggestions while redirecting in-flight putaways. NOT Bin deactivation (a frozen Bin remains active, counts toward the Free-tier Bin quota, and cannot be modified or deactivated until unfrozen).
- System Administrator — Fixed operational role responsible for configuring warehouse topology, rules, and staff role assignments or Pending Invitations. NOT Warehouse Owner (cannot execute Danger Zone deletion or remove the Warehouse Owner).
- Tier Level — The immutable positive integer rack height (`1..99`, where `1` is the lowest floor/ground level) derived directly from a Bin's 4th canonical address segment (`Tier`) and stored as a putaway preference hint for downstream workflows. NOT a separate editable form field and NOT a forklift/MHE access lock.
- Warehouse Manager / Supervisor — Fixed operational role monitoring dashboards, adjusting order priorities, freezing or unblocking bins, and approving discrepancy or audit adjustments. NOT System Administrator (operates warehouse processes rather than tenant or staff setup).
- Warehouse Owner — The Account Holder who created a Custom Warehouse, holding exclusive authority to delete it in the Danger Zone, manage staff or restore admin access, and use the unrestricted Role Switcher. NOT System Administrator (an invited member can hold System Administrator without being able to delete the warehouse or remove the owner).
- WMS Operator / Dispatcher — Fixed operational role maintaining SKU catalog, packaging, partners, inbound ASNs, outbound orders, and task release. NOT Warehouse Manager / Supervisor (handles document and catalog flow rather than supervisor approvals).
- Zone — A named, typed operational area within a warehouse (`Receiving`, `Storage`, `Quarantine`, `Packing`, `Expedition`) identified by a unique zone code per warehouse (immutable once any Bin exists in the Zone). NOT a Bin (a Zone groups Bins by operational purpose rather than holding stock directly).

## Invariants

- Every Custom Warehouse is strictly tenant-isolated: an Account Holder can never read or mutate data belonging to a warehouse where they do not hold an active membership.
- The Free-tier Custom Warehouse cap (1) counts only owned Custom Warehouses, never invited memberships or the Sandbox Warehouse.
- The Free-tier Seat cap (5) counts active members plus unexpired Pending Invitations atomically; a warehouse can never exceed its Seat limit.
- A Custom Warehouse can never lose its Warehouse Owner or its last System Administrator (the Warehouse Owner always retains an irrevocable right to manage staff and restore System Administrator access).
- Active role selection is strictly scoped to a `(Account Holder, warehouse)` pair and re-verified against current role grants on every protected action.
- Verified external sign-in (Google) is never silently merged into an existing unverified email-and-password account.
- The Free-tier Bin cap (100) counts active Bins per Custom Warehouse atomically across single creation, bulk generation, and reactivation; Sandbox Warehouse is excluded from the Custom Warehouse Bin cap and enforces an independent 200-active-Bin ceiling.
- A Bin's 5-level canonical address is unique within its warehouse and immutable once created; a Zone's code and operational type are immutable once it contains any Bin, and a Zone cannot be deleted while it contains any Bin.
- A Bin cannot be deactivated while it holds stock or open tasks, and a currently frozen Bin cannot be edited, deactivated, or deleted until unfrozen by a Warehouse Manager / Supervisor.
