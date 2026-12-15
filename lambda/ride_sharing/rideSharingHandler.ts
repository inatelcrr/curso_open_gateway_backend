import { APIGatewayProxyEvent, APIGatewayProxyResult, Context } from 'aws-lambda';
import { Logger } from '@aws-lambda-powertools/logger';
import { DynamoDBClient } from '@aws-sdk/client-dynamodb';
import { DynamoDBDocumentClient, GetCommand, ScanCommand } from '@aws-sdk/lib-dynamodb';
import { DeviceNumberVerificationResponse, DeviceSwapRetrieveResponse, OpenGatewayService, SimSwapRetrieveResponse } from 'opengatewaylayer'
import { UserPhoneInfoService } from 'userphoneinfolayer'
import { AuthorizationCodeTransactionService } from 'authorizationcodetransactionlayer';

interface RideSharingModel {
    id: string;
    destination: string;
    origin: string;
    car: string;
    driver: string;
    driverPhoneNumber: string
}

interface RideSharingRequest {
    rideId: string;
    transactionId: string
}

interface PassengerVerifications {
    phoneNumberVerified?: boolean
    simSwapValid?: boolean
    deviceSwapValid?: boolean
    userRegistrationValid?: boolean
    approved: boolean
}

interface DriverVerifications {
    simSwaped?: boolean
    callInProgress?: boolean
    kycTenureValid?: boolean
}

type RideSharingErrorStatus = 'NONE' | 'TRANSACTION_NOT_FOUND' | 'WRONG_FLOW_TYPE' | 'WRONG_PHONE_NUMBER' | 'NO_AUTHORIZATION_CODE' | 'RIDE_NOT_FOUND' | 'PASSENGER_REGISTRATION_NOT_FOUND' | 
                                'PASSENGER_NAME_NOT_MATCH' | 'PASSENGER_DOCUMENT_NOT_MATCH' | 'PASSENGER_VERIFICATIONS_FAILED'
interface RideSharingResponse {
    rideId: string;
    passengerVerifications?: PassengerVerifications,
    driverVerifications?: DriverVerifications,
    errorStatus: RideSharingErrorStatus
}

const SERVICE_NAME = "RideSharing"

const logger = new Logger({
    serviceName: SERVICE_NAME
});

const ddbClient = new DynamoDBClient({});
const docClient = DynamoDBDocumentClient.from(ddbClient);

const userPhoneInfoService = new UserPhoneInfoService({
    userPhoneInfoTableName: process.env.USER_PHONE_INFO_TABLE_NAME!,
    userRegistrationTableName: process.env.USER_REGISTRATION_TABLE_NAME!
});

const authorizationCodeService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!
})

let openGatewayService: OpenGatewayService | undefined;

const ONE_HOUR_MS = 60 * 60 * 1000;

export const handler = async (event: APIGatewayProxyEvent, context: Context): Promise<APIGatewayProxyResult> => {
    const userId = event.requestContext.authorizer?.claims.username

    logger.info('Ride sharing handler...')

    const method = event.httpMethod;

    if (method === 'GET') {
        const rides = await getAvailableRides();

        logger.info('Returning the ride sharing response');
        return {
            statusCode: 200,
            body: JSON.stringify(rides)
        };
    } else if (method === 'POST') {
        logger.info('Starting the ride sharing validations')

        if (!openGatewayService) {
            openGatewayService = await OpenGatewayService.create({
                openGatewayClientIdParameterName: process.env.OPEN_GATEWAY_CLIENT_ID_PARAM_NAME!,
                openGatewayClientSecretParameterName: process.env.OPEN_GATEWAY_CLIENT_SECRET_PARAM_NAME!,
                openGatewayBaseUrlParameterName: process.env.OPEN_GATEWAY_BASE_URL_PARAM_NAME!,
                openGatewayAuthorizationCallbackUrl: process.env.OPEN_GATEWAY_AUTHORIZATION_CALLBACK_URL!,
                logger: logger
            });
        }

        const rideSharingRequest = JSON.parse(event.body!) as RideSharingRequest
        const transactionId = rideSharingRequest.transactionId
        const ride = await getRide(rideSharingRequest.rideId);
        if (!ride) {
            logger.error('Ride not found', { transactionId });
            return {
                statusCode: 200,
                body: JSON.stringify({
                    errorStatus: 'RIDE_NOT_FOUND',
                    rideId: rideSharingRequest.rideId
                } as RideSharingResponse)
            }
        }

        const userRegistration = await userPhoneInfoService.getUserRegistration(userId)
        if (!userRegistration) {
            logger.error('User registration info not found', { transactionId });
            return {
                statusCode: 200,
                body: JSON.stringify({
                    errorStatus: 'PASSENGER_REGISTRATION_NOT_FOUND',
                    rideId: rideSharingRequest.rideId
                } as RideSharingResponse)
            }
        }
        const phoneNumber = userRegistration.phoneNumber

        const authorizationCodeTransaction = await authorizationCodeService.getTransaction(transactionId)
        if (!authorizationCodeTransaction) {
            logger.error('Transaction not found', { transactionId })
            return {
                statusCode: 200,
                body: JSON.stringify({
                    errorStatus: 'TRANSACTION_NOT_FOUND',
                    rideId: rideSharingRequest.rideId
                } as RideSharingResponse)
            }
        }

        if (authorizationCodeTransaction.flowType != 'RIDE_SHARING') {
            logger.error('Wrong flow type', { transactionId })
            return {
                statusCode: 200,
                body: JSON.stringify({
                    errorStatus: 'WRONG_FLOW_TYPE',
                    rideId: rideSharingRequest.rideId
                } as RideSharingResponse)
            }
        }

        if (phoneNumber != authorizationCodeTransaction.phoneNumber) {
            logger.error('Wrong phone number', { transactionId })
            return {
                statusCode: 200,
                body: JSON.stringify({
                    errorStatus: 'WRONG_PHONE_NUMBER',
                    rideId: rideSharingRequest.rideId
                } as RideSharingResponse)
            }
        }

        if (!authorizationCodeTransaction.authorizationCode) {
            logger.error('There is no authorization code in the transaction', { transactionId })
            return {
                statusCode: 200,
                body: JSON.stringify({
                    errorStatus: 'NO_AUTHORIZATION_CODE',
                    rideId: rideSharingRequest.rideId
                } as RideSharingResponse)
            }
        }

        //Verificações do passageiro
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

        if (numberVerificationResult.isVerified == false || simSwapped == true || deviceSwapped == true) {
            logger.error('User registration info not found', { transactionId });
            const rideSharingResponse: RideSharingResponse = {
                rideId: rideSharingRequest.rideId,
                passengerVerifications: {
                    phoneNumberVerified: numberVerificationResult.isVerified,
                    simSwapValid: !simSwapped,
                    deviceSwapValid: !deviceSwapped,
                    approved: false,
                },
                errorStatus: 'PASSENGER_VERIFICATIONS_FAILED'
            }
            return {
                statusCode: 200,
                body: JSON.stringify(rideSharingResponse)
            };
        }

        if (userRegistration.idDocument == null || userRegistration.idDocument.isApproved == false) {
            logger.error('User idDocument not match', { transactionId });
            const rideSharingResponse: RideSharingResponse = {
                rideId: rideSharingRequest.rideId,
                passengerVerifications: {
                    phoneNumberVerified: numberVerificationResult.isVerified,
                    simSwapValid: !simSwapped,
                    deviceSwapValid: !deviceSwapped,
                    userRegistrationValid: false,
                    approved: false,
                },
                errorStatus: 'PASSENGER_DOCUMENT_NOT_MATCH'
            }
            return {
                statusCode: 200,
                body: JSON.stringify(rideSharingResponse)
            };
        }

        if (userRegistration.name == null || userRegistration.name.isApproved == false) {
            logger.error('User name not match', { transactionId });
            const rideSharingResponse: RideSharingResponse = {
                rideId: rideSharingRequest.rideId,
                passengerVerifications: {
                    phoneNumberVerified: numberVerificationResult.isVerified,
                    simSwapValid: !simSwapped,
                    deviceSwapValid: !deviceSwapped,
                    userRegistrationValid: false,
                    approved: false,
                },
                errorStatus: 'PASSENGER_NAME_NOT_MATCH'
            }
            return {
                statusCode: 200,
                body: JSON.stringify(rideSharingResponse)
            };
        }

        const passengerVerifications: PassengerVerifications = {
            phoneNumberVerified: numberVerificationResult.isVerified,
            simSwapValid: !simSwapped,
            deviceSwapValid: !deviceSwapped,
            userRegistrationValid: true,
            approved: true,
        }

        //Verificações do motorista        
        const tenureResponse = await openGatewayService.retrieveTenureFlow({
            transactionId: transactionId,
            phoneNumber: ride.driverPhoneNumber,
            tenureDate: "2024-01-01"
        })
        logger.info(`Is tenure date valid: ${tenureResponse.isValid}`, { transactionId });
        const driverVerifications: DriverVerifications = {
            kycTenureValid: tenureResponse.isValid
        }

        const driverSimSwapResult = await openGatewayService.checkLatestSIMSwapDateFlow({
            transactionId: transactionId,
            phoneNumber: ride.driverPhoneNumber,
            maxAgeInHours: 12
        })
        driverVerifications.simSwaped = driverSimSwapResult.swapped

        const scamSignalRetrieveResponse = await openGatewayService.scamSignalFlow({
            transactionId: transactionId,
            phoneNumber: ride.driverPhoneNumber
        })
        logger.info(`Scam signal call in progress: ${scamSignalRetrieveResponse.callInProgress}`, { transactionId });
        driverVerifications.callInProgress = scamSignalRetrieveResponse.callInProgress

        const rideSharingResponse: RideSharingResponse = {
            rideId: rideSharingRequest.rideId,
            passengerVerifications: passengerVerifications,
            driverVerifications: driverVerifications,
            errorStatus: 'NONE'
        }
        return {
            statusCode: 200,
            body: JSON.stringify(rideSharingResponse)
        };
    } else {
        return {
            statusCode: 405,
            body: JSON.stringify({ message: 'Method not allowed' })
        };
    }
}

async function getAvailableRides(): Promise<RideSharingModel[]> {
    const result = await docClient.send(new ScanCommand({
        TableName: process.env.RIDE_SHARING_TABLE_NAME!
    }));

    return (result.Items as RideSharingModel[] || [])
}

async function getRide(id: string): Promise<RideSharingModel | null> {
    const result = await docClient.send(new GetCommand({
        TableName: process.env.RIDE_SHARING_TABLE_NAME!,
        Key: { id },
    }));
    return result.Item as RideSharingModel || null;
}