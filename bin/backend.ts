#!/usr/bin/env node
import * as cdk from 'aws-cdk-lib/core';
import { LambdaLayersStack } from '../lib/layers/lambda-layers-stack';
import { AuthorizationCodeFunctionStack } from '../lib/authorization_code/authorization_code_functions-stack';
import { AuthorizationCodeApiGatewayStack } from '../lib/authorization_code/authorization_code_api_gateway-stack';
import { SigninTriggerFunctionsStack } from '../lib/authentication/signin_trigger_functions-stack';
import { UserPhoneInfoStack } from '../lib/user_registration/user_phone_info-stack';
import { MobileApiGatewayStack } from '../lib/api_gateway/mobile_api_gateway-stack';
import { RideSharingStack } from '../lib/ride_sharing/ride_sharing-stack';

const app = new cdk.App();

const env: cdk.Environment = {
    account: process.env.CDK_DEFAULT_ACCOUNT,
    region: "sa-east-1"
};

const tags = {
    team: "xGMobile",
    cost: "OpenGateway",
}

const lambdaLayersStack = new LambdaLayersStack(app, 'LambdaLayersStack', {
    env: env,
    tags: tags
})

const authorizationCodeFunctionStack = new AuthorizationCodeFunctionStack(app, 'AuthorizationCodeFunctionStack', {
    env: env,
    tags: tags,
    powerToolsLayer: lambdaLayersStack.powerToolsLayer,
})
authorizationCodeFunctionStack.addDependency(lambdaLayersStack)

const authorizationCodeApiGatewayStack = new AuthorizationCodeApiGatewayStack(app, 'AuthorizationCodeApiGateway', {
    env: env,
    tags: tags,
    authorizationCodeCallbackHandler: authorizationCodeFunctionStack.authorizationCodeCallbackHandler,
    authorizationCodeTransactionHandler: authorizationCodeFunctionStack.authorizationCodeTransactionHandler,
})
authorizationCodeApiGatewayStack.addDependency(authorizationCodeFunctionStack)

const userPhoneInfoStack = new UserPhoneInfoStack(app, 'UserPhoneInfoFunctionsStack', {
    env: env,
    tags: tags,
    powerToolsLayer: lambdaLayersStack.powerToolsLayer,
    authorizationCodeTransactionDdb: authorizationCodeFunctionStack.authorizationCodeTransactionDdb,
    authorizationCallbackUrl: authorizationCodeApiGatewayStack.authorizationCallbackUrl,
    openGatewayClientId: authorizationCodeFunctionStack.openGatewayClientId,
    openGatewayClientSecret: authorizationCodeFunctionStack.openGatewayClientSecret,
    openGatewayBaseUrl: authorizationCodeFunctionStack.openGatewayBaseUrl,
})
userPhoneInfoStack.addDependency(lambdaLayersStack)
userPhoneInfoStack.addDependency(authorizationCodeFunctionStack)

const signinTriggerFunctionsStack = new SigninTriggerFunctionsStack(app, 'SigninTriggerFunctionsStack', {
    env: env,
    tags: tags,
    powerToolsLayer: lambdaLayersStack.powerToolsLayer,
    authorizationCodeTransactionDdb: authorizationCodeFunctionStack.authorizationCodeTransactionDdb,
    userPhoneInfoDdb: userPhoneInfoStack.userPhoneInfoDdb,
    userRegistrationDdb: userPhoneInfoStack.userRegistrationDdb,
    authorizationCallbackUrl: authorizationCodeApiGatewayStack.authorizationCallbackUrl,
    openGatewayClientId: authorizationCodeFunctionStack.openGatewayClientId,
    openGatewayClientSecret: authorizationCodeFunctionStack.openGatewayClientSecret,
    openGatewayBaseUrl: authorizationCodeFunctionStack.openGatewayBaseUrl,
})
signinTriggerFunctionsStack.addDependency(lambdaLayersStack)
signinTriggerFunctionsStack.addDependency(authorizationCodeFunctionStack)
signinTriggerFunctionsStack.addDependency(userPhoneInfoStack)
signinTriggerFunctionsStack.addDependency(authorizationCodeApiGatewayStack)

const rideSharingStack = new RideSharingStack(app, 'RideSharingStack', {
    env: env,
    tags: tags,
    powerToolsLayer: lambdaLayersStack.powerToolsLayer,
    userPhoneInfoDdb: userPhoneInfoStack.userPhoneInfoDdb,
    userRegistrationDdb: userPhoneInfoStack.userRegistrationDdb,
    authorizationCodeTransactionDdb: authorizationCodeFunctionStack.authorizationCodeTransactionDdb,
    authorizationCallbackUrl: authorizationCodeApiGatewayStack.authorizationCallbackUrl,
    openGatewayClientId: authorizationCodeFunctionStack.openGatewayClientId,
    openGatewayClientSecret: authorizationCodeFunctionStack.openGatewayClientSecret,
    openGatewayBaseUrl: authorizationCodeFunctionStack.openGatewayBaseUrl,
})
rideSharingStack.addDependency(lambdaLayersStack)
rideSharingStack.addDependency(userPhoneInfoStack)
rideSharingStack.addDependency(authorizationCodeFunctionStack)
rideSharingStack.addDependency(authorizationCodeApiGatewayStack)

const mobileApiGatewayStack = new MobileApiGatewayStack(app, 'MobileApiGatewayStack', {
    env: env,
    tags: tags,
    userPhoneInfoHandler: userPhoneInfoStack.userPhoneInfoHandler,
    userRegistrationHandler: userPhoneInfoStack.userRegistrationHandler,
    rideSharingHandler: rideSharingStack.rideSharingHandler,
    preSignUpHandler: signinTriggerFunctionsStack.preSignUpHandler,
    verifyAuthChallengeResponseHandler: signinTriggerFunctionsStack.verifyAuthChallengeResponseHandler,
    createAuthChallengeHandler: signinTriggerFunctionsStack.createAuthChallengeHandler,
    defineAuthChallengeHandler: signinTriggerFunctionsStack.defineAuthChallengeHandler,
    preAuthenticationHandler: signinTriggerFunctionsStack.preAuthenticationHandler,
    preTokenGenerationHandler: signinTriggerFunctionsStack.preTokenGenerationHandler,
    postConfirmationHandler: signinTriggerFunctionsStack.postConfirmationHandler,
})
mobileApiGatewayStack.addDependency(userPhoneInfoStack)
mobileApiGatewayStack.addDependency(signinTriggerFunctionsStack)
mobileApiGatewayStack.addDependency(rideSharingStack)