import { Context, VerifyAuthChallengeResponseTriggerEvent } from "aws-lambda"
import { Logger } from "@aws-lambda-powertools/logger";
import { AuthorizationCodeTransactionService, SignInAnswer } from 'authorizationcodetransactionlayer';
import { OpenGatewayService, DeviceNumberVerificationResponse, SimSwapRetrieveResponse, DeviceSwapRetrieveResponse } from 'opengatewaylayer'
import { UserPhoneInfoService } from 'userphoneinfolayer'

const LOGGER_SERVICE_NAME = "CustomAuthentication"

const logger = new Logger({
    serviceName: LOGGER_SERVICE_NAME
});

let openGatewayService: OpenGatewayService | undefined;

const authorizationCodeService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!
})

const userPhoneInfoService = new UserPhoneInfoService({
    userPhoneInfoTableName: process.env.USER_PHONE_INFO_TABLE_NAME!,
    userRegistrationTableName: process.env.USER_REGISTRATION_TABLE_NAME!
})

const ONE_HOUR_MS = 60 * 60 * 1000;

export const handler = async (event: VerifyAuthChallengeResponseTriggerEvent, context: Context): Promise<VerifyAuthChallengeResponseTriggerEvent> => {
    logger.info('Starting verify auth challenge response handler....')

    if (!openGatewayService) {
        openGatewayService = await OpenGatewayService.create({
            openGatewayClientIdParameterName: process.env.OPEN_GATEWAY_CLIENT_ID_PARAM_NAME!,
            openGatewayClientSecretParameterName: process.env.OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME!,
            openGatewayBaseUrlParameterName: process.env.OPEN_GATEWAY_BASE_URL_PARAM_NAME!,
            openGatewayAuthorizationCallbackUrl: process.env.OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL!,
            logger: logger
        });
    }

    const answer = JSON.parse(event.request.challengeAnswer) as SignInAnswer

    const transactionId = answer.transactionId;
    const flowType = answer.flowType
    const phoneNumber = event.request.userAttributes.phone_number;

    const authorizationCodeTransaction = await authorizationCodeService.getTransaction(transactionId)
    if (!authorizationCodeTransaction) {
        logger.error('Transaction not found', { transactionId })
        throw new Error('Transaction not found')
    }

    if (authorizationCodeTransaction.flowType != flowType) {
        logger.error('Wrong flow type', { transactionId })
        throw new Error('Wrong flow type')
    }

    if (phoneNumber != authorizationCodeTransaction.phoneNumber) {
        logger.error('Wrong phone number', { transactionId })
        throw new Error('Wrong phone number')
    }

    if (!authorizationCodeTransaction.authorizationCode) {
        logger.error('There is no authorization code in the transaction', { transactionId })
        throw new Error('There is no authorization code in the transaction')
    }

    const verificationResults = await Promise.allSettled([
        openGatewayService.numberVerificationFlow({
            transactionId: transactionId,
            authorizationCode: authorizationCodeTransaction.authorizationCode,
            phoneNumber: phoneNumber
        }),
        openGatewayService.retrieveLatestSIMSwapDateFlow({
            transactionId: transactionId,
            phoneNumber: phoneNumber,
        }),
        openGatewayService.retrieveLatestDeviceSwapDateFlow({
            transactionId: transactionId,
            phoneNumber: phoneNumber,
        })
    ]);
    const numberVerificationResult: DeviceNumberVerificationResponse = (verificationResults[0].status === 'fulfilled'
        ? verificationResults[0].value
        : {
            isVerified: false,
        })
    const simSwapResult: SimSwapRetrieveResponse = verificationResults[1].status === 'fulfilled'
        ? verificationResults[1].value
        : {
            latestSimSwapChange: Date.now(),
        };
    const deviceSwapResult: DeviceSwapRetrieveResponse = verificationResults[2].status === 'fulfilled'
        ? verificationResults[2].value
        : {
            latestDeviceChange: Date.now(),
        };

    let scope = 'none';
    let answerCorrect = false

    const simSwapped = (Date.now() - (simSwapResult.latestSimSwapChange ?? 0)) < ONE_HOUR_MS;
    const deviceSwapped = (Date.now() - (deviceSwapResult.latestDeviceChange ?? 0)) < ONE_HOUR_MS;

    if (numberVerificationResult.isVerified && !simSwapped && deviceSwapped) {
        scope = 'read';
        answerCorrect = true
    } else if (numberVerificationResult.isVerified && !simSwapped && !deviceSwapped) {
        scope = 'read,write';
        answerCorrect = true
    }

    if (scope !== 'none') {
        logger.info('User is authenticated', { transactionId })
    } else {
        logger.error('User is not authenticated', { transactionId })
    }
    logger.info(`Number verification: ${numberVerificationResult.isVerified} - Sim swap: ${simSwapped} - Device swap: ${deviceSwapped}`)

    await userPhoneInfoService.updateUserPhoneInfo(event.userName, {
        grantedScope: scope === 'read,write' ? 'READ_WRITE' : 'READ',
        isNumberVerificationValid: numberVerificationResult.isVerified,
        isDeviceSwapValid: !deviceSwapped,
        latestDeviceSwap: deviceSwapResult.latestDeviceChange,
        isSimSwapValid: !simSwapped,
        latestSimSwapChange: simSwapResult.latestSimSwapChange,
        latestOpenGatewayVerification: Date.now(),
    })

    if (answerCorrect) {
        await authorizationCodeService.createUserScopeTransaction({
            phoneNumber: phoneNumber,
            transactionId: transactionId,
            scope: scope
        })
    }

    logger.info('Finishing the verify auth challenge response trigger', { transactionId })
    logger.info(`Is user authenticated: ${answerCorrect}`, { transactionId })

    event.response.answerCorrect = answerCorrect
    return event;
}