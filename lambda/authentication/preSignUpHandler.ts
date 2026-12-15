import { Context, PreSignUpTriggerEvent } from "aws-lambda"
import { Logger } from "@aws-lambda-powertools/logger";
import { AuthorizationCodeTransactionService } from 'authorizationcodetransactionlayer';
import { OpenGatewayService, DeviceNumberVerificationResponse, SimSwapRetrieveResponse, DeviceSwapRetrieveResponse } from 'opengatewaylayer'

const LOGGER_SERVICE_NAME = "CustomAuthentication"

const logger = new Logger({
    serviceName: LOGGER_SERVICE_NAME
});

let openGatewayService: OpenGatewayService | undefined;

const authorizationCodeService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!
})

const ONE_HOUR_MS = 60 * 60 * 1000;

export const handler = async (event: PreSignUpTriggerEvent, context: Context): Promise<PreSignUpTriggerEvent> => {
    logger.info('Starting pre sign up handler....')

    if (!openGatewayService) {
        openGatewayService = await OpenGatewayService.create({
            openGatewayClientIdParameterName: process.env.OPEN_GATEWAY_CLIENT_ID_PARAM_NAME!,
            openGatewayClientSecretParameterName: process.env.OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME!,
            openGatewayBaseUrlParameterName: process.env.OPEN_GATEWAY_BASE_URL_PARAM_NAME!,
            openGatewayAuthorizationCallbackUrl: process.env.OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL!,
            logger: logger
        });
    }

    if (!event.request.clientMetadata) {
        throw new Error('Client metadata is required')
    }

    const phoneNumber = event.request.userAttributes.phone_number
    const transactionId = event.request.clientMetadata?.transactionId

    if (!transactionId) {
        logger.error('Missing transactionId')
        throw new Error('TransactionId is required')
    }

    if (!phoneNumber) {
        logger.error('Phone number is required', { transactionId })
        throw new Error('Phone number is required')
    }

    const authorizationCodeTransaction = await authorizationCodeService.getTransaction(transactionId)
    if (!authorizationCodeTransaction) {
        logger.error('Transaction not found', { transactionId })
        throw new Error('Transaction not found')
    }

    if (authorizationCodeTransaction.flowType != 'SIGNUP') {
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

    logger.info('Starting sign up process', { transactionId })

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

    const simSwapped = (Date.now() - (simSwapResult.latestSimSwapChange ?? 0)) < ONE_HOUR_MS;
    const deviceSwapped = (Date.now() - (deviceSwapResult.latestDeviceChange ?? 0)) < ONE_HOUR_MS;

    if (numberVerificationResult.isVerified && !simSwapped && !deviceSwapped) {
        logger.info('Registering and confirming the user', { transactionId })
        event.response.autoConfirmUser = true
        event.response.autoVerifyPhone = true
    } else {
        logger.error('User not confirmed', { transactionId })
        event.response.autoConfirmUser = false
        event.response.autoVerifyPhone = false
    }

    logger.info(`Number verification: ${numberVerificationResult.isVerified} - Sim swap: ${simSwapped} - Device swap: ${deviceSwapped}`)

    //await authorizationCodeService.deleteTransaction(transactionId)

    if (event.response.autoConfirmUser === false) {
        throw new Error('Verification failed')
    }

    return event
}