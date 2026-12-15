import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { Logger } from '@aws-lambda-powertools/logger';
import { KycMatchOGApiRequest, KycMatchValidationResult, OpenGatewayService } from 'opengatewaylayer'
import { UserPhoneInfoService, KycMatchApiRequest, KycMatchApiResponse, KycMatchModel } from 'userphoneinfolayer'
import { AuthorizationCodeTransactionService } from 'authorizationcodetransactionlayer';

const SERVICE_NAME = "UserRegistration"

const logger = new Logger({
    serviceName: SERVICE_NAME
});

const userPhoneInfoService = new UserPhoneInfoService({
    userPhoneInfoTableName: process.env.USER_PHONE_INFO_TABLE_NAME!,
    userRegistrationTableName: process.env.USER_REGISTRATION_TABLE_NAME!
});

const authorizationCodeService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!
})

let openGatewayService: OpenGatewayService | undefined;

export const handler = async (event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> => {
    logger.info('User registration handler...')
    const method = event.httpMethod;
    const userPoolId = event.requestContext.authorizer?.claims.iss.split("amazonaws.com/")[1]
    const userId = event.requestContext.authorizer?.claims.username

    if (method === 'GET') {
        logger.info('Fetching existing KYC Match data')

        const kycMatchModel = await userPhoneInfoService.getUserRegistration(userId)
        if (!kycMatchModel) {
            logger.error('KYC Match data not found')
            return {
                statusCode: 200,
                body: JSON.stringify({
                    validatedAt: 0
                } as KycMatchApiResponse)
            }
        } else {
            logger.info('Responding back the KYC Match data')
            const kycMatchApiResponse = userPhoneInfoService.kycMatchModelToKycMatchApiResponse(kycMatchModel)
            return {
                statusCode: 200,
                body: JSON.stringify(kycMatchApiResponse)
            }
        }
    } else if (method === 'POST') {
        logger.info('Starting the KYC Match data validation')

        if (!openGatewayService) {
            openGatewayService = await OpenGatewayService.create({
                openGatewayClientIdParameterName: process.env.OPEN_GATEWAY_CLIENT_ID_PARAM_NAME!,
                openGatewayClientSecretParameterName: process.env.OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME!,
                openGatewayBaseUrlParameterName: process.env.OPEN_GATEWAY_BASE_URL_PARAM_NAME!,
                openGatewayAuthorizationCallbackUrl: process.env.OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL!,
                logger: logger
            });
        }

        const kycMatchApiRequest = JSON.parse(event.body!) as KycMatchApiRequest

        logger.info('Fetching the authorization code transaction')
        const authorizationCodeTransaction = await authorizationCodeService.getTransaction(kycMatchApiRequest.transactionId)
        if (!authorizationCodeTransaction) {
            logger.error('Authorization code transaction not found')
            return {
                statusCode: 404,
                body: JSON.stringify({ message: 'Authorization code transaction not found' })
            }
        }

        if (!authorizationCodeTransaction.authorizationCode) {
            logger.error('Authorization code not found')
            return {
                statusCode: 400,
                body: JSON.stringify({ message: 'Authorization code not found' })
            }
        }
        const transactionId = authorizationCodeTransaction.id

        if (authorizationCodeTransaction.flowType != 'USER_REGISTRATION') {
            logger.error('Wrong flow type', { transactionId })
            throw new Error('Wrong flow type')
        }
        
        const authenticatedUserInfo = await userPhoneInfoService.getAuthenticatedUserInfo(userPoolId, userId);

        //TODO: validação adicional para evitar uma chamada que com certeza será recusada pelo Open Gateway
        if (authenticatedUserInfo.phone_number != authorizationCodeTransaction.phoneNumber) {
            logger.error('Wrong phone number', { transactionId })
            throw new Error('Wrong phone number')
        }

        const kycMatchOGApiRequest: KycMatchOGApiRequest = kycMatchApiRequestToKycMatchOGApiRequest(authorizationCodeTransaction.phoneNumber, kycMatchApiRequest)

        logger.info('Starting the KYC Match data validation flow')
        const kycMatchValidationResult = await openGatewayService.kycMatchAuthorizationCodeFlow({
            kycMatchOGApiRequest: kycMatchOGApiRequest,
            transactionId: transactionId,
            authorizationCode: authorizationCodeTransaction.authorizationCode
        })

        await userPhoneInfoService.createUserRegistration(kycMatchValidationResultToKycMatchModel({
            userId: userId,
            phoneNumber: authorizationCodeTransaction.phoneNumber,
            kycMatchValidationResult: kycMatchValidationResult
        }))

        const kycMatchApiResponse: KycMatchApiResponse = kycMatchValidationResultToKycMatchApiResponse(kycMatchValidationResult)
        return {
            statusCode: 200,
            body: JSON.stringify(kycMatchApiResponse)
        }
    } else {
        return {
            statusCode: 400,
            body: JSON.stringify({
                message: "Bad request"
            })
        };
    }
}

function kycMatchValidationResultToKycMatchModel(options: {
    userId: string, 
    phoneNumber: string,
    kycMatchValidationResult: KycMatchValidationResult
}): KycMatchModel {
    return {
        id: options.userId,
        phoneNumber: options.phoneNumber,
        validatedAt: options.kycMatchValidationResult.validatedAt,
        email: options.kycMatchValidationResult.email,
        idDocument: options.kycMatchValidationResult.idDocument,
        name: options.kycMatchValidationResult.name,
        streetName: options.kycMatchValidationResult.streetName,
        streetNumber: options.kycMatchValidationResult.streetNumber
    };
}

function kycMatchApiRequestToKycMatchOGApiRequest(phoneNumber: string, kycMatchApiRequest: KycMatchApiRequest): KycMatchOGApiRequest {
    return {
        phoneNumber: phoneNumber,
        name: kycMatchApiRequest.name,
        idDocument: kycMatchApiRequest.idDocument,
        email: kycMatchApiRequest.email,
        streetName: kycMatchApiRequest.streetName,
        streetNumber: kycMatchApiRequest.streetNumber,
    };
}

function kycMatchValidationResultToKycMatchApiResponse(kycMatchValidationResult: KycMatchValidationResult): KycMatchApiResponse {
    return {
        validatedAt: kycMatchValidationResult.validatedAt,
        email: kycMatchValidationResult.email,
        idDocument: kycMatchValidationResult.idDocument,
        name: kycMatchValidationResult.name,
        streetName: kycMatchValidationResult.streetName,
        streetNumber: kycMatchValidationResult.streetNumber
    };
}