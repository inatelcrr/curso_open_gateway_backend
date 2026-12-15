import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { Logger } from '@aws-lambda-powertools/logger';
import { UserPhoneInfoService, UserPhoneInfoApiResponse } from 'userphoneinfolayer'

const SERVICE_NAME = "UserRegistration"

const logger = new Logger({
    serviceName: SERVICE_NAME
});

const userPhoneInfoService = new UserPhoneInfoService({
    userPhoneInfoTableName: process.env.USER_PHONE_INFO_TABLE_NAME!,
    userRegistrationTableName: process.env.USER_REGISTRATION_TABLE_NAME!
});

export const handler = async (event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> => {
    const transactionId = event.requestContext.requestId;
    logger.info('User phone info handler...', { transactionId })

    const method = event.httpMethod;
    const userId = event.requestContext.authorizer?.claims.username

    if (method === 'GET') {
        const userPhoneInfo = await userPhoneInfoService.getUserPhoneInfo(userId)
        if (!userPhoneInfo) {
            logger.info('User phone info not found...')
            return {
                statusCode: 404,
                body: JSON.stringify({
                    message: 'User phone info not found'
                })
            }
        } else {
            const userPhoneInfoApiResponse: UserPhoneInfoApiResponse = userPhoneInfo
            return {
                statusCode: 200,
                body: JSON.stringify(userPhoneInfoApiResponse)
            }
        }
    } else {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: 'Method not allowed' })
        };
    }
}