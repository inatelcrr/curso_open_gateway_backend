import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { Logger } from '@aws-lambda-powertools/logger';
import { AuthorizationCodeCallbackResponse, AuthorizationCodeStateRequest, AuthorizationCodeTransactionService } from "authorizationcodetransactionlayer";

const SERVICE_NAME = "AuthorizationCodeFlow"

const logger = new Logger({
    serviceName: SERVICE_NAME
});

const authorizationCodeTransactionService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!
})

export const handler = async (event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> => {
    logger.info('Authorization code callback handler...')
    const queryStringParameters = event.queryStringParameters

    if (queryStringParameters?.state === undefined) {
        logger.error("Missing state parameter");

        const authorizationCodeCallbackResponse: AuthorizationCodeCallbackResponse = {
            message: "Missing state parameter"
        }

        return {
            statusCode: 404,
            body: JSON.stringify(authorizationCodeCallbackResponse)
        }
    }
    const state = queryStringParameters?.state;
    //TODO: para não expor dados sensíveis do usuário, utilize algum tipo de criptografia
    const stateRequest = JSON.parse(Buffer.from(state, 'base64').toString('utf-8')) as AuthorizationCodeStateRequest;
    const transactionId = stateRequest.transactionId

    if (queryStringParameters?.code === undefined) {
        const errorMessage = `There is no authorization code in the callback. Open Gateway callback error: ${queryStringParameters?.error} - description: ${queryStringParameters?.error_description}`
        logger.error(errorMessage, { transactionId });

        const authorizationCodeCallbackResponse: AuthorizationCodeCallbackResponse = {
            transactionId: transactionId,
            message: errorMessage
        }

        return {
            statusCode: 400,
            body: JSON.stringify(authorizationCodeCallbackResponse),
        }
    }

    const authorizationCode = queryStringParameters.code

    const transaction = await authorizationCodeTransactionService.getTransaction(stateRequest.transactionId)
    if (transaction === undefined) {
        logger.error("Transaction not found", { transactionId });

        const authorizationCodeCallbackResponse: AuthorizationCodeCallbackResponse = {
            transactionId: transactionId,
            message: "Transaction not found"
        }

        return {
            statusCode: 404,
            body: JSON.stringify(authorizationCodeCallbackResponse)
        }
    }

    if (stateRequest.phoneNumber != transaction?.phoneNumber) {
        logger.error('Wrong phone number', { transactionId })

        const authorizationCodeCallbackResponse: AuthorizationCodeCallbackResponse = {
            transactionId: transactionId,
            message: "Wrong phone number"
        }

        return {
            statusCode: 400,
            body: JSON.stringify(authorizationCodeCallbackResponse)
        }
    }

    await authorizationCodeTransactionService.updateTransaction(transactionId, authorizationCode)

    const authorizationCodeCallbackResponse: AuthorizationCodeCallbackResponse = {
        transactionId: transactionId,
        message: "OK"
    }

    return {
        statusCode: 200,
        body: JSON.stringify(authorizationCodeCallbackResponse),
    }
}