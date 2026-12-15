import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { Logger } from '@aws-lambda-powertools/logger';
import { AuthorizationCodeTransactionService, AuthorizationCodeTransactionRequest, AuthorizationCodeTransactionResponse, AuthorizationCodeStateRequest } from "authorizationcodetransactionlayer";
import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';

const SERVICE_NAME = "AuthorizationCodeFlow"

const logger = new Logger({
    serviceName: SERVICE_NAME
});

const authorizationCodeTransactionService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!
})

const ssmClient = new SSMClient({});

let openGatewayClientId: string | undefined;
async function getOpenGatewayClientId(): Promise<string> {
    if (!openGatewayClientId) {
        const { Parameter } = await ssmClient.send(
            new GetParameterCommand({ Name: process.env.OPEN_GATEWAY_CLIENT_ID_PARAM_NAME })
        );
        openGatewayClientId = Parameter!.Value!;
    }
    return openGatewayClientId;
}

let openGatewayBaseUrl: string | undefined;
async function getOpenGatewayBaseUrl(): Promise<string> {
    if (!openGatewayBaseUrl) {
        const { Parameter } = await ssmClient.send(
            new GetParameterCommand({ Name: process.env.OPEN_GATEWAY_BASE_URL_PARAM_NAME })
        );
        openGatewayBaseUrl = Parameter!.Value!;
    }
    return openGatewayBaseUrl;
}

export const handler = async (event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> => {
    const transactionId = event.requestContext.requestId;
    logger.info('Authorization code transaction handler...', { transactionId })

    const authorizationCodeTransactionRequest = JSON.parse(event.body!) as AuthorizationCodeTransactionRequest

    const authorizationCodeTransaction = await authorizationCodeTransactionService.createTransaction({
        transactionId: transactionId,
        phoneNumber: authorizationCodeTransactionRequest.phoneNumber,
        flowType: authorizationCodeTransactionRequest.flowType
    })

    const authorizationCodeStateRequest: AuthorizationCodeStateRequest = {
        transactionId: transactionId,
        phoneNumber: authorizationCodeTransactionRequest.phoneNumber,
        authorizationCodeFlow: authorizationCodeTransactionRequest.flowType
    }

    //TODO: para não expor dados sensíveis do usuário, utilize algum tipo de criptografia
    const state = Buffer.from(JSON.stringify(authorizationCodeStateRequest)).toString('base64');

    const authorizationCodeTransactionResponse: AuthorizationCodeTransactionResponse = {
        transactionId: transactionId,
        expiresInSeconds: authorizationCodeTransaction.expiresInSeconds,
        clientId: await getOpenGatewayClientId(),
        baseUrl: await getOpenGatewayBaseUrl(),
        callbackUrl: `https://${event.requestContext.apiId}.execute-api.${process.env.AWS_REGION!}.amazonaws.com/${event.requestContext.stage}/authorizationcodecallback`,
        state: state
    };

    logger.info('Returning the authorization code transaction response', { transactionId });
    return {
        statusCode: 201,
        body: JSON.stringify(authorizationCodeTransactionResponse)
    };
}