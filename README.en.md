# Backend application to host on AWS, developed during the Open Gateway training course

🇧🇷 [Leia em português](README.md)

This project was created during an Open Gateway training course, which you can learn more about via the links below. The project itself is a backend built using AWS CDK (TypeScript) for the **Open Gateway** (CAMARA) demonstration mobile app. It features passwordless login via custom Amazon Cognito authentication triggers (Number Verification, SIM Swap, and Device Swap), an OAuth authorization code flow integrated with Open Gateway, user phone information and registration (KYC Match), and a simulated ride-sharing API.

· Developed by xGMobile - EMBRAPII Inatel Competence Center in 5G and 6G Networks.

📖 Do you want to know more about Open Gateway? Discover our **online training courses**:
- [Training in Open Gateway - Android](https://online.inatel.br/curso/capacitacao-em-open-gateway-android/)
- [Training in Open Gateway - iOS](https://online.inatel.br/curso/capacitacao-em-open-gateway-ios/)

The project regarding the applications for mobile devices are found in the following repositories:
- [Android application](https://github.com/inatelcrr/curso_open_gateway_android)
- [iOS application](https://github.com/inatelcrr/curso_open_gateway_ios)
  
Tags: Open Gateway, AWS, AWS Cloud Development Kit, AWS Lambda, TypeScript

## Requirements

| Item | Version |
|---|---|
| Node.js | 24 |
| npm | Bundled with Node.js |
| AWS CLI | v2, with credentials configured for the target account |
| AWS CDK | Installed through `npm install` (`npx cdk`) |
| Docker | Running locally. The Lambda layers are bundled in a Node.js 24 container |
| Open Gateway | Sandbox or production credentials (client id, client secret and base URL) |

## Installation

1. Clone the repository and install the dependencies.

   ```bash
   git clone <repository-url>
   cd curso_open_gateway_backend
   npm install
   ```

2. Configure the AWS credentials and select the account used by the deployment. `bin/backend.ts` reads the account from `CDK_DEFAULT_ACCOUNT`, which the CDK CLI fills from your credentials. The region is fixed to `sa-east-1`.

   ```bash
   aws configure            # or: aws sso login --profile <profile>
   export AWS_PROFILE=<profile>
   ```

3. Bootstrap the account (first time only).

   ```bash
   npx cdk bootstrap
   ```

4. Deploy all stacks.

   ```bash
   npx cdk deploy --all
   ```

5. Set the Open Gateway credentials. The deploy creates the SSM parameters with the placeholder `Initial parameter value`. Replace them with your real values (the client secret should be saved as a `SecureString` or rotated by your own process):

   ```bash
   aws ssm put-parameter --region sa-east-1 --overwrite --name /open-gateway/client-id     --type String --value "<client-id>"
   aws ssm put-parameter --region sa-east-1 --overwrite --name /open-gateway/client-secret --type String --value "<client-secret>"
   aws ssm put-parameter --region sa-east-1 --overwrite --name /open-gateway/base-url      --type String --value "https://<open-gateway-host>/"
   ```

6. Use the API Gateway URLs and the Cognito app client id printed by the deploy in the Android app `config.json`.

## Useful commands

| Command | Description |
|---|---|
| `npm run build` | Compile TypeScript |
| `npm run watch` | Compile on change |
| `npm run test` | Run Jest unit tests |
| `npx cdk diff` | Compare the deployed stacks with the local code |
| `npx cdk synth` | Emit the CloudFormation templates |
| `npx cdk destroy --all` | Remove all stacks |

## Project structure

```
bin/backend.ts   CDK app entry point (stack wiring, account and region)
lib/             CDK stacks
├── layers/               Lambda layers (Powertools, Open Gateway, auth code, user phone info)
├── authorization_code/   Authorization code functions, DynamoDB table and API
├── authentication/       Cognito custom auth trigger functions
├── user_registration/    User phone info and registration functions
├── ride_sharing/         Ride sharing function and sample rides
└── api_gateway/          Mobile API and Cognito user pool
lambda/          Lambda handlers, grouped like lib/
layers/          Shared code packaged as Lambda layers
test/            Jest tests
```

## Security notes

- Never commit Open Gateway credentials, AWS keys or account-specific files (`cdk.out/`, `.env`).
- Credentials live in SSM Parameter Store and are read by the functions at runtime, with IAM permissions limited to the parameters each function needs.
- The ride sharing phone numbers in `lib/ride_sharing/ride_sharing-stack.ts` are fictitious sample data.
- Stacks use `RemovalPolicy.DESTROY` on DynamoDB tables. Change it before using this project in production.
