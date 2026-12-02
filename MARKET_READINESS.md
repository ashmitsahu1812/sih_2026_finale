# PRAMANA market-readiness plan

## Product stage

PRAMANA is currently a concept demo with synthetic study data. Its dashboard can summarize study milestones and adverse-event entries, but the current code is not ready to store or process real participant, safety, or trial data.

## Immediate code changes

- Backend startup no longer drops study, adverse-event, or audit tables.
- Synthetic sample records are seeded only when `DEMO_MODE=true` and the study table is empty.
- The audit hash chain now continues from its stored tail after a server restart.
- Optional Firebase Google sign-in verifies ID tokens in the API; server role checks and organization-scoped queries are enabled outside demo mode.
- Demo mode remains synthetic and uses a simulated role header; it does not authenticate users.
- The demo tampering endpoint returns 404 unless `DEMO_MODE=true`; the UI control is limited to development builds.
- Audit text now describes hash-chain verification without claiming the log is immutable or ALCOA+ compliant.

## Release blockers for a real-study pilot

1. **Identity and access:** Configure a Firebase project and trusted role assignment, then add study/site-level authorization within each organization. Current production-mode API checks enforce role and organization claims; the demo role picker is not authentication.
2. **Data protection:** Set rules for what participant data is collected, minimize identifiers, encrypt connections and stored data, restrict support access, and document retention, deletion, backup, restore, and incident response.
3. **Validated records:** Define the intended use and required records with a sponsor, investigator, ethics committee, and regulatory specialist. Implement controlled corrections, attributable timestamps, audit review, exports, and validation evidence for each intended workflow.
4. **Production platform:** Replace the local SQLite prototype with a managed, backed-up database and a deployment model that supports tenant isolation, monitoring, recovery, and controlled releases.
5. **Operational quality:** Add input validation, error handling, security review, dependency updates, accessibility checks, a test plan, user training, and support procedures.
6. **Product scope:** Pick one initial buyer and workflow (for example, sponsor portfolio oversight or site safety reporting), then confirm it with a small number of intended users before broadening the product.

## Suggested sequence

1. Keep real participant and safety data out of the current prototype.
2. Agree on the first pilot user, site count, workflow, and whether the system is a record system or a reporting layer.
3. Write the data-flow, access-control, retention, and validation requirements with the pilot organization.
4. Build the secure pilot architecture and implement one end-to-end workflow.
5. Complete independent security review, workflow validation, backup/restore exercises, and user acceptance before loading real data.

## India-specific reference points

These sources should be reviewed with qualified clinical-research, privacy, and security specialists for the product's exact intended use:

- CDSCO: [New Drugs and Clinical Trials Rules, 2019](https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2022/new_DC_rules/New%20Drugs%20and%20Clinical%20Trials%20Rules%2C%202019.pdf)
- CDSCO: [Indian Good Clinical Practices guideline](https://cdsco.gov.in/opencms/resources/UploadCDSCOWeb/2018/UploadPublic_NoticesFiles/Indian%20GCP%20guideline_19.08.24%20V1-Circular.pdf) — includes expectations around computerised-system validation, access controls, records, backups, and documented procedures.
- MeitY: [Digital Personal Data Protection Rules, 2025](https://www.meity.gov.in/documents/act-and-policies/digital-personal-data-protection-rules-2025-gDOxUjMtQWa?pageTitle=Digital-Personal-Data-Protection-Rules-2025)
