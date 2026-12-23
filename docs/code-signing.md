# Windows code signing and SmartScreen

## Why Windows displays "Unknown publisher"

The current NSIS and MSI installers are unsigned. Windows therefore cannot display a verified publisher. This is separate from whether the application is malicious.

For GitHub distribution, the release workflow now requires Microsoft Artifact Signing. It signs the application executable before Tauri bundles it, signs both installers, and verifies all three signatures before creating a draft release. Pull-request CI and development builds remain unsigned test builds.

Signing identifies the publisher and gives Windows a stable publisher-reputation signal. It does **not** guarantee that the first version will never show a SmartScreen warning. Microsoft explains that reputation builds from both the publisher certificate and the file hash; a brand-new app can still be considered unrecognised until enough clean downloads accumulate. See [Microsoft's SmartScreen guidance](https://learn.microsoft.com/en-us/windows/apps/package-and-deploy/smartscreen-reputation).

Microsoft Artifact Signing (formerly Trusted Signing) is Microsoft's recommended service for non-Store distribution. The Basic plan is listed at USD 9.99/month for up to 5,000 signatures; identity verification is required. See [Artifact Signing pricing](https://azure.microsoft.com/en-in/products/artifact-signing/).

## One-time Azure setup

The signing workflow is wired to GitHub Actions OpenID Connect. It does not require exporting a private-key file or storing a long-lived Azure client secret in GitHub.

1. Create an Azure Artifact Signing account and a public-trust certificate profile. Complete Microsoft's identity verification and note the region-specific endpoint.
2. Create a Microsoft Entra app registration for the GitHub workflow.
3. Add a federated identity credential to that app registration: provider/scenario **GitHub Actions**; repository `diplomaticfellow/Shihab-release`; entity type **Environment**; environment name `shihab-signing`; audience `api://AzureADTokenExchange`.
4. Assign the app registration the **Artifact Signing Certificate Profile Signer** role on the certificate profile.
5. In GitHub repository Settings → Secrets and variables → Actions, add these repository secrets: `SHIHAB_AZURE_CLIENT_ID`, `SHIHAB_AZURE_TENANT_ID`, and `SHIHAB_AZURE_SUBSCRIPTION_ID`.
6. Add these repository variables: `SHIHAB_SIGNING_ENDPOINT`, `SHIHAB_SIGNING_ACCOUNT_NAME`, and `SHIHAB_CERTIFICATE_PROFILE_NAME`.

Never commit signing credentials or private keys. The workflow uses only the OIDC identity configured for the `shihab-signing` GitHub environment.

## Release behaviour

- PR/CI workflows continue to create unsigned installers for testing.
- A version-tagged production release stops before packaging if any signing setting is missing.
- The release workflow builds the executable without bundling, signs it, bundles the signed executable without binary patching, signs the NSIS and MSI installers, validates all signatures, and only then creates a draft GitHub Release.
- Keep using the same signing identity for every Shihab version so publisher reputation can accumulate.
- Do not modify a signed executable or installer after signing.
