import { SSMClient, GetParameterCommand } from '@aws-sdk/client-ssm';
import { Logger } from '@aws-lambda-powertools/logger';

//Open Gateway API models
interface TokenResponse {
    access_token: string;
    expires_in: number;
    refresh_token?: string;
    token_type: string;
    id_token?: string;
    scope: string;
    purpose?: string;
}

interface TenureApiRequest {
    tenureDate: string;
}

interface TenureApiResponse {
    tenureDateCheck: boolean;
    contractType: string;
}

interface TenureResponse {
    isValid: boolean;
    contractType: string;
}

interface DeviceNumberVerificationApiRequest {
    phoneNumber: string;
}

interface DeviceNumberVerificationApiResponse {
    devicePhoneNumberVerified: boolean;
}

export interface DeviceNumberVerificationResponse {
    isVerified: boolean;
}

interface SimSwapRetrieveApiRequest {
    phoneNumber: string;
}

interface SimSwapCheckApiRequest {
    phoneNumber: string;
    maxAge: number;
}

interface ScamSignalRetrieveApiRequest {
    phoneNumber: string;
}

interface ScamSignalRetrieveApiResponse {
    callInProgress: boolean;
    callStartTime?: string;
}

export interface ScamSignalRetrieveResponse {
    isValid: boolean
    callInProgress: boolean;
    callStartTime?: string;
}

interface SimSwapRetrieveApiResponse {
    phoneNumber: string
    latestSimChange?: string
}

interface SimSwapCheckApiResponse {
    swapped: boolean
}

export interface SimSwapRetrieveResponse {
    latestSimSwapChange?: number
}

export interface SimSwapCheckResponse {
    swapped: boolean
}

interface DeviceSwapRetrieveApiRequest {
    phoneNumber: string
}

interface DeviceSwapCheckApiRequest {
    phoneNumber: string
    maxAge: number;
}

interface DeviceSwapRetrieveApiResponse {
    phoneNumber: string
    latestDeviceChange?: string
}

interface DeviceSwapCheckApiResponse {
    swapped: boolean
}

export interface DeviceSwapRetrieveResponse {
    latestDeviceChange?: number
}

export interface DeviceSwapCheckResponse {
    swapped: boolean
}

export interface KycMatchOGApiRequest {
    phoneNumber: string
    name?: string,
    idDocument?: string,
    email?: string,
    streetName?: string,
    streetNumber?: string,
}

enum KycMatchTypeApiResponse {
    TRUE = "true",
    FALSE = "false",
    NOT_AVAILABLE = "not_available"
}

interface KycMatchResponse {
    idDocumentMatch?: KycMatchTypeApiResponse,
    nameMatch?: KycMatchTypeApiResponse,
    nameMatchScore?: number,
    streetNameMatch?: KycMatchTypeApiResponse,
    streetNameMatchScore?: number,
    streetNumberMatch?: KycMatchTypeApiResponse,
    streetNumberMatchScore?: number,
    emailMatch?: KycMatchTypeApiResponse,
    emailMatchScore?: number,
}

export interface KycMatchDataValidation {
    content: string,
    match: boolean,
    matchScore: number,
    isApproved: boolean,
    isChecked: boolean,
    isAvailable: boolean,
}

export interface KycMatchValidationResult {
    validatedAt: number,
    idDocument?: KycMatchDataValidation,
    name?: KycMatchDataValidation,
    streetName?: KycMatchDataValidation,
    streetNumber?: KycMatchDataValidation,
    email?: KycMatchDataValidation,
}

interface CibaAuthRequestIdResponse {
    auth_req_id: string,
    expires_in: number,
    interval: number
}

export class OpenGatewayService {
    private openGatewayClientId: string
    private openGatewayClientSecret: string
    private openGatewayBaseUrl: string
    private openGatewayAuthorizationCallbackUrl: string
    private logger: Logger;

    private constructor(options: {
        openGatewayClientId: string
        openGatewayClientSecret: string
        openGatewayBaseUrl: string
        openGatewayAuthorizationCallbackUrl: string
        logger: Logger
    }) {
        this.openGatewayBaseUrl = options.openGatewayBaseUrl
        this.openGatewayClientId = options.openGatewayClientId
        this.openGatewayClientSecret = options.openGatewayClientSecret
        this.openGatewayAuthorizationCallbackUrl = options.openGatewayAuthorizationCallbackUrl
        this.logger = options.logger
    }

    static async create(options: {
        openGatewayClientIdParameterName: string
        openGatewayClientSecretParameterName: string
        openGatewayBaseUrlParameterName: string
        openGatewayAuthorizationCallbackUrl: string
        logger: Logger    
    }) {
        const ssmClient = new SSMClient({});

        const openGatewayClientIdParam = await ssmClient.send(
            new GetParameterCommand({ Name: options.openGatewayClientIdParameterName })
        );
        const openGatewayClientId = openGatewayClientIdParam!.Parameter!.Value!

        const openGatewayClientSecretParam = await ssmClient.send(
            new GetParameterCommand({ Name: options.openGatewayClientSecretParameterName })
        );
        const openGatewayClientSecret = openGatewayClientSecretParam!.Parameter!.Value!

        const openGatewayBaseUrlParam = await ssmClient.send(
            new GetParameterCommand({ Name: options.openGatewayBaseUrlParameterName })
        );
        const openGatewayBaseUrl = openGatewayBaseUrlParam!.Parameter!.Value!

        return new OpenGatewayService({
            openGatewayBaseUrl: openGatewayBaseUrl,
            openGatewayClientId: openGatewayClientId,
            openGatewayClientSecret: openGatewayClientSecret,
            openGatewayAuthorizationCallbackUrl: options.openGatewayAuthorizationCallbackUrl,
            logger: options.logger
        })
    }

    async numberVerificationFlow(options: {
        transactionId: string,
        authorizationCode: string,
        phoneNumber: string
    }): Promise<DeviceNumberVerificationResponse> {
        this.logger.info('Number verification flow', { transactionId: options.transactionId });

        this.logger.info('Requesting access token', { transactionId: options.transactionId });

        const accessToken = await this.getAccessTokenAuthorizationCode({
            authorizationCode: options.authorizationCode
        });
        this.logger.info('Access token received', { transactionId: options.transactionId });

        this.logger.info('Verifying phone number', { transactionId: options.transactionId });

        if (!(await this.isNumberVerified({
            accessToken: accessToken,
            phoneNumber: options.phoneNumber
        }
        ))) {
            this.logger.error('Phone number is not verified', { transactionId: options.transactionId });
            return {
                isVerified: false,
            }
        }
        this.logger.info('Phone number verified', { transactionId: options.transactionId });
        return {
            isVerified: true,
        }
    }

    private async isNumberVerified(options: {
        accessToken: string,
        phoneNumber: string
    }): Promise<boolean> {
        const url = `${this.openGatewayBaseUrl}/number-verification/v0/verify`;
        const deviceNumberVerificationApiRequest: DeviceNumberVerificationApiRequest = { phoneNumber: options.phoneNumber }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(deviceNumberVerificationApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to verify the phone number: ${response.status}`);
        }

        const responseJson = await response.json() as DeviceNumberVerificationApiResponse;
        return responseJson.devicePhoneNumberVerified;
    }

    async retrieveLatestSIMSwapDateFlow(options: {
        transactionId: string,
        phoneNumber: string
    }): Promise<SimSwapRetrieveResponse> {
        this.logger.info('Starting latest SIM swap date flow', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA authorization request ID', { transactionId: options.transactionId });
        const authRequestId = await this.getCibaAuthRequestId({
            phoneNumber: options.phoneNumber,
            scope: "dpv:FraudPreventionAndDetection#sim-swap"
        });
        this.logger.info('CIBA authorization request ID received', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA access token', { transactionId: options.transactionId });
        const accessToken = await this.getAccessTokenCiba({
            authRequestId: authRequestId
        });
        this.logger.info('Access token received', { transactionId: options.transactionId });

        this.logger.info('Retrieving latest SIM swap date', { transactionId: options.transactionId });
        const latestSimSwapChange = await this.getLatestSimSwapChange({
            accessToken: accessToken,
            phoneNumber: options.phoneNumber
        })
        this.logger.info(`Latest SIM swap date retrieved: ${latestSimSwapChange}`, { transactionId: options.transactionId });

        return {
            latestSimSwapChange: latestSimSwapChange,
        }
    }

    private async getLatestSimSwapChange(options: {
        accessToken: string,
        phoneNumber: string
    }): Promise<number | undefined> {
        const url = `${this.openGatewayBaseUrl}/sim-swap/v0/retrieve-date`;
        const simSwapRetrieveApiRequest: SimSwapRetrieveApiRequest = { phoneNumber: options.phoneNumber }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(simSwapRetrieveApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to retrieve latest SIM swap change: ${response.status}`);
        }

        const responseJson = await response.json() as SimSwapRetrieveApiResponse;
        return responseJson.latestSimChange ? new Date(responseJson.latestSimChange).getTime() : undefined;
    }

    async checkLatestSIMSwapDateFlow(options: {
        transactionId: string,
        phoneNumber: string,
        maxAgeInHours: number
    }): Promise<SimSwapCheckResponse> {
        this.logger.info('Latest SIM swap check flow', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA authorization request ID', { transactionId: options.transactionId });
        const authRequestId = await this.getCibaAuthRequestId({
            phoneNumber: options.phoneNumber,
            scope: "dpv:FraudPreventionAndDetection#sim-swap"
        });
        this.logger.info('CIBA authorization request ID received', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA access token', { transactionId: options.transactionId });
        const accessToken = await this.getAccessTokenCiba({
            authRequestId: authRequestId
        });
        this.logger.info('Access token received', { transactionId: options.transactionId });

        this.logger.info('Checking latest SIM swap date', { transactionId: options.transactionId });
        const latestSimSwapCheck = await this.checkLatestSimSwapChange({
            accessToken: accessToken,
            phoneNumber: options.phoneNumber,
            maxAgeInHours: options.maxAgeInHours
        })
        this.logger.info(`Latest SIM swap checked: ${latestSimSwapCheck}`, { transactionId: options.transactionId });

        return {
            swapped: latestSimSwapCheck,
        }
    }

    private async checkLatestSimSwapChange(options: {
        accessToken: string,
        phoneNumber: string,
        maxAgeInHours: number
    }): Promise<boolean> {
        const url = `${this.openGatewayBaseUrl}/sim-swap/v0/check`;
        const simSwapCheckApiRequest: SimSwapCheckApiRequest = {
            phoneNumber: options.phoneNumber,
            maxAge: options.maxAgeInHours
        }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(simSwapCheckApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to check latest SIM swap change: ${response.status}`);
        }

        const responseJson = await response.json() as SimSwapCheckApiResponse;
        return responseJson.swapped;
    }

    async retrieveLatestDeviceSwapDateFlow(options: {
        transactionId: string,
        phoneNumber: string
    }): Promise<DeviceSwapRetrieveResponse> {
        this.logger.info('Starting latest device swap date flow', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA authorization request ID', { transactionId: options.transactionId });
        const authRequestId = await this.getCibaAuthRequestId({
            phoneNumber: options.phoneNumber,
            scope: "dpv:FraudPreventionAndDetection#device-swap"
        });
        this.logger.info('CIBA authorization request ID received', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA access token', { transactionId: options.transactionId });
        const accessToken = await this.getAccessTokenCiba({
            authRequestId: authRequestId
        });
        this.logger.info('Access token received', { transactionId: options.transactionId });

        this.logger.info('Retrieving latest device swap date', { transactionId: options.transactionId });
        const latestDeviceSwap = await this.getLatestDeviceSwapDate({
            accessToken: accessToken,
            phoneNumber: options.phoneNumber
        })
        this.logger.info(`Latest SIM swap date retrieved: ${latestDeviceSwap}`, { transactionId: options.transactionId });

        return {
            latestDeviceChange: latestDeviceSwap,
        }
    }

    private async getLatestDeviceSwapDate(options: {
        accessToken: string,
        phoneNumber: string
    }): Promise<number | undefined> {
        const url = `${this.openGatewayBaseUrl}/device-swap/v0.1/retrieve-date`;
        const deviceSwapRetrieveApiRequest: DeviceSwapRetrieveApiRequest = { phoneNumber: options.phoneNumber }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(deviceSwapRetrieveApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to retrieve latest device swap change: ${response.status}`);
        }

        const responseJson = await response.json() as DeviceSwapRetrieveApiResponse;
        return responseJson.latestDeviceChange ? new Date(responseJson.latestDeviceChange).getTime() : undefined;
    }

    //Do not implement it
    async checkLatestDeviceSwapDateFlow(options: {
        transactionId: string,
        phoneNumber: string,
        maxAgeInHours: number
    }): Promise<DeviceSwapCheckResponse> {
        this.logger.info('Latest device swap check flow', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA authorization request ID', { transactionId: options.transactionId });
        const authRequestId = await this.getCibaAuthRequestId({
            phoneNumber: options.phoneNumber,
            scope: "dpv:FraudPreventionAndDetection#device-swap"
        });
        this.logger.info('CIBA authorization request ID received', { transactionId: options.transactionId });

        this.logger.info('Requesting CIBA access token', { transactionId: options.transactionId });
        const accessToken = await this.getAccessTokenCiba({
            authRequestId: authRequestId
        });
        this.logger.info('Access token received', { transactionId: options.transactionId });

        this.logger.info('Checking latest device swap', { transactionId: options.transactionId });
        const latestDeviceSwapCheck = await this.checkLatestDeviceSwapDate({
            accessToken: accessToken,
            phoneNumber: options.phoneNumber,
            maxAgeInHours: options.maxAgeInHours
        })
        this.logger.info(`Latest SIM swap date checked: ${latestDeviceSwapCheck}`, { transactionId: options.transactionId });

        return {
            swapped: latestDeviceSwapCheck,
        }
    }

    //Do not implement it
    private async checkLatestDeviceSwapDate(options: {
        accessToken: string,
        phoneNumber: string,
        maxAgeInHours: number
    }): Promise<boolean> {
        const url = `${this.openGatewayBaseUrl}/device-swap/v0.1/check`;
        const deviceSwapCheckApiRequest: DeviceSwapCheckApiRequest = {
            phoneNumber: options.phoneNumber,
            maxAge: options.maxAgeInHours
        }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(deviceSwapCheckApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to check latest device swap change: ${response.status}`);
        }

        const responseJson = await response.json() as DeviceSwapCheckApiResponse;
        return responseJson.swapped;
    }

    async retrieveTenureFlow(options: {
        transactionId: string,
        phoneNumber: string,
        tenureDate: string
    }): Promise<TenureResponse> {
        this.logger.info('Starting Tenure flow', { transactionId: options.transactionId });

        try {
            this.logger.info('Requesting CIBA authorization request ID', { transactionId: options.transactionId });
            const authRequestId = await this.getCibaAuthRequestId({
                phoneNumber: options.phoneNumber,
                scope: "dpv:FraudPreventionAndDetection#kyc-tenure"
            });
            this.logger.info('CIBA authorization request ID received', { transactionId: options.transactionId });

            this.logger.info('Requesting CIBA access token', { transactionId: options.transactionId });
            const accessToken = await this.getAccessTokenCiba({
                authRequestId: authRequestId
            });
            this.logger.info('Access token received', { transactionId: options.transactionId });

            this.logger.info('Retrieving Tenure', { transactionId: options.transactionId });
            const kycTenureChange = await this.getTenureCheck({
                accessToken: accessToken,
                tenureDate: options.tenureDate
            });
            this.logger.info(`Tenure retrieved: ${kycTenureChange}`, { transactionId: options.transactionId });

            if (kycTenureChange && kycTenureChange.tenureDateCheck) {
                this.logger.info('Tenure is valid', { transactionId: options.transactionId });
            } else if (kycTenureChange && !kycTenureChange.tenureDateCheck) {
                this.logger.info('Tenure is not valid', { transactionId: options.transactionId });
            } else {
                this.logger.error('Error retrieving Tenure', { transactionId: options.transactionId });
            }

            return {
                isValid: kycTenureChange.tenureDateCheck,
                contractType: kycTenureChange.contractType,
            };
        } catch (error: unknown) {
            this.logger.error('Error in Tenure flow', { transactionId: options.transactionId, error: (error as Error).message });

            return {
                isValid: false,
                contractType: 'UNKNOWN',
            };
        }
    }

    private async getTenureCheck(options: {
        accessToken: string,
        tenureDate: string
    }): Promise<TenureApiResponse> {
        const url = `${this.openGatewayBaseUrl}/kyc-tenure/v0.1/check-tenure`;
        const kycTenureRetrieveApiRequest: TenureApiRequest = { tenureDate: options.tenureDate }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(kycTenureRetrieveApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            const errorBody = await response.json();
            this.logger.error(`Failed to retrieve Tenure change: ${response.status}`, { errorBody });
            throw new Error(`Failed to retrieve Tenure change: ${response.status}`);
        }

        const responseJson = await response.json() as TenureApiResponse;

        return responseJson;
    }

    async scamSignalFlow(options: {
        transactionId: string,
        phoneNumber: string,
    }): Promise<ScamSignalRetrieveResponse> {
        this.logger.info('Starting Scam Signal flow', { transactionId: options.transactionId });

        try {
            this.logger.info('Requesting CIBA authorization request ID', { transactionId: options.transactionId });
            const authRequestId = await this.getCibaAuthRequestId({
                phoneNumber: options.phoneNumber,
                scope: "dpv:FraudPreventionAndDetection#scam-signal"
            });
            this.logger.info('CIBA authorization request ID received', { transactionId: options.transactionId });

            this.logger.info('Requesting CIBA access token', { transactionId: options.transactionId });
            const accessToken = await this.getAccessTokenCiba({
                authRequestId: authRequestId
            });
            this.logger.info('Access token received', { transactionId: options.transactionId });

            this.logger.info('Retrieving Scam Signal', { transactionId: options.transactionId });
            const scamSignalResponse = await this.getScamSignalChange({
                accessToken: accessToken,
                phoneNumber: options.phoneNumber
            });
            this.logger.info(`Scam Signal retrieved`);

            this.logger.info(`Call in progress: ${scamSignalResponse.callInProgress}`, { transactionId: options.transactionId });

            return {
                isValid: true,
                callInProgress: scamSignalResponse.callInProgress,
                callStartTime: scamSignalResponse.callStartTime
            }
        } catch (error: unknown) {
            this.logger.error('Error in Scam Signal flow', { transactionId: options.transactionId, error: (error as Error).message });

            return {
                isValid: false,
                callInProgress: false,
            };
        }
    }

    private async getScamSignalChange(options: {
        accessToken: string,
        phoneNumber: string
    }): Promise<ScamSignalRetrieveApiResponse> {
        const url = `${this.openGatewayBaseUrl}/scam-signal/v0.2/verify`;
        const request: ScamSignalRetrieveApiRequest = {
            phoneNumber: options.phoneNumber
        }
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(request)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to retrieve Scam Signal change: ${response.status}`);
        }

        this.logger.info(`Scam Signal response data, URL: ${url}`);

        const responseJson = await response.json() as ScamSignalRetrieveApiResponse;

        return responseJson;
    }

    //Do not implement it
    private parseDurationToSeconds(duration: string): number {
        const match = duration.match(/PT(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?/);
        if (!match) return 0;

        const hours = parseInt(match[1] || '0');
        const minutes = parseInt(match[2] || '0');
        const seconds = parseInt(match[3] || '0');

        return hours * 3600 + minutes * 60 + seconds;
    }

    async kycMatchAuthorizationCodeFlow(options: {
        kycMatchOGApiRequest: KycMatchOGApiRequest,
        transactionId: string,
        authorizationCode: string
    }): Promise<KycMatchValidationResult> {
        this.logger.info('Starting KYC Match with Authorization Code flow', { transactionId: options.transactionId });

        this.logger.info('Requesting access token', { transactionId: options.transactionId });
        const accessToken = await this.getAccessTokenAuthorizationCode({
            authorizationCode: options.authorizationCode
        });
        this.logger.info('Access token received', { transactionId: options.transactionId });

        this.logger.info('Executing KYC Match', { transactionId: options.transactionId });

        const kycMatchResponse = await this.executeKycMatch({
            accessToken: accessToken,
            kycMatchOGApiRequest: options.kycMatchOGApiRequest
        })

        const kycMatchValidationResult: KycMatchValidationResult = this.createKycMatchValidationResult(options.kycMatchOGApiRequest, kycMatchResponse);

        return kycMatchValidationResult
    }

    async kycMatchCibaFlow(kycMatchOGApiRequest: KycMatchOGApiRequest): Promise<KycMatchValidationResult> {
        this.logger.info('Starting KYC Match with CIBA flow');

        this.logger.info('Requesting CIBA authorization request ID');
        const authRequestId = await this.getCibaAuthRequestId({
            phoneNumber: kycMatchOGApiRequest.phoneNumber,
            scope: "dpv:FraudPreventionAndDetection#kyc-match"
        });
        this.logger.info('CIBA authorization request ID received');

        this.logger.info('Requesting CIBA access token');
        const accessToken = await this.getAccessTokenCiba({
            authRequestId: authRequestId
        });
        this.logger.info('Access token received');

        this.logger.info('Executing KYC Match');
        const kycMatchResponse = await this.executeKycMatch({
            accessToken: accessToken,
            kycMatchOGApiRequest: kycMatchOGApiRequest
        })

        const kycMatchValidationResult: KycMatchValidationResult = this.createKycMatchValidationResult(kycMatchOGApiRequest, kycMatchResponse);

        return kycMatchValidationResult
    }

    private async executeKycMatch(options: {
        accessToken: string,
        kycMatchOGApiRequest: KycMatchOGApiRequest
    }): Promise<KycMatchResponse> {
        const url = `${this.openGatewayBaseUrl}/kyc-match/v0.2/match`;                                                
        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/json',
                authorization: `Bearer ${options.accessToken}`
            },
            body: JSON.stringify(options.kycMatchOGApiRequest)
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            this.logger.error(await response.json())
            throw new Error(`Failed to validate the KYC Match data: ${response.status}`);
        }

        return await response.json() as KycMatchResponse;
    }

    private createKycMatchValidationResult(kycMatchOGApiRequest: KycMatchOGApiRequest, kycMatchResponse: KycMatchResponse) {
        const createValidationWithScore = (
            content: string,
            match: KycMatchTypeApiResponse | undefined,
            scoreThreshold: number,
            matchScore?: number
        ): KycMatchDataValidation => {
            const score = matchScore || 0;

            return {
                content,
                match: match === KycMatchTypeApiResponse.TRUE,
                matchScore: (match === KycMatchTypeApiResponse.TRUE) ? 100 : score,
                isApproved: (match === KycMatchTypeApiResponse.TRUE || score >= scoreThreshold),
                isChecked: true,
                isAvailable: match !== undefined && match !== KycMatchTypeApiResponse.NOT_AVAILABLE
            };
        };

        const createValidationWithoutScore = (
            content: string,
            apiResponse: KycMatchTypeApiResponse | undefined
        ): KycMatchDataValidation => {
            const match = apiResponse === KycMatchTypeApiResponse.TRUE;

            return {
                content,
                match: match,
                matchScore: match ? 100 : 0,
                isApproved: match,
                isChecked: true,
                isAvailable: apiResponse !== undefined && apiResponse !== KycMatchTypeApiResponse.NOT_AVAILABLE
            };
        };

        const kycMatchValidationResult: KycMatchValidationResult = {
            validatedAt: Date.now()
        };

        if (kycMatchOGApiRequest.idDocument) {
            kycMatchValidationResult.idDocument = createValidationWithoutScore(
                kycMatchOGApiRequest.idDocument,
                kycMatchResponse.idDocumentMatch
            );
        }

        if (kycMatchOGApiRequest.name) {
            kycMatchValidationResult.name = createValidationWithScore(
                kycMatchOGApiRequest.name,
                kycMatchResponse.nameMatch,
                95,
                kycMatchResponse.nameMatchScore
            );
        }

        if (kycMatchOGApiRequest.streetName) {
            kycMatchValidationResult.streetName = createValidationWithScore(
                kycMatchOGApiRequest.streetName,
                kycMatchResponse.streetNameMatch,
                85,
                kycMatchResponse.streetNameMatchScore
            );
        }

        if (kycMatchOGApiRequest.streetNumber) {
            kycMatchValidationResult.streetNumber = createValidationWithScore(
                kycMatchOGApiRequest.streetNumber,
                kycMatchResponse.streetNumberMatch,
                95,
                kycMatchResponse.streetNumberMatchScore
            );
        }

        if (kycMatchOGApiRequest.email) {
            kycMatchValidationResult.email = createValidationWithScore(
                kycMatchOGApiRequest.email,
                kycMatchResponse.emailMatch,
                100,
                kycMatchResponse.emailMatchScore
            );
        }

        return kycMatchValidationResult;
    }

    private async getAccessTokenAuthorizationCode(options: {
        authorizationCode: string
    }): Promise<string> {
        const encodedParams = new URLSearchParams();
        encodedParams.set('grant_type', 'authorization_code');
        encodedParams.set('code', options.authorizationCode);
        encodedParams.set('redirect_uri', this.openGatewayAuthorizationCallbackUrl);

        const credentials = Buffer.from(`${this.openGatewayClientId}:${this.openGatewayClientSecret}`).toString('base64');
        const url = `${this.openGatewayBaseUrl}/token`;

        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/x-www-form-urlencoded',
                authorization: `Basic ${credentials}`
            },
            body: encodedParams.toString()
        } as RequestInit;

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            throw new Error(`Failed to get access token: ${response.status}`);
        }

        const responseJson = await response.json() as TokenResponse;
        return responseJson.access_token;
    }

    private async getCibaAuthRequestId(options: {
        phoneNumber: string,
        scope: string
    }): Promise<string> {
        const encodedParams = new URLSearchParams();
        encodedParams.set('login_hint', `tel:${options.phoneNumber}`);
        encodedParams.set('scope', options.scope);

        const credentials = Buffer.from(`${this.openGatewayClientId}:${this.openGatewayClientSecret}`).toString('base64');
        const url = `${this.openGatewayBaseUrl}/bc-authorize`;

        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/x-www-form-urlencoded',
                authorization: `Basic ${credentials}`
            },
            body: encodedParams.toString()
        } as RequestInit;

        this.logger.info(`URL called to get CIBA 1 auth request ID}`);

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            const errorBody = await response.json();
            this.logger.error(`Failed to get CIBA auth request ID: ${response.status}`, { errorBody });
            throw new Error(`Failed to get CIBA auth request ID: ${response.status}`);
        }

        const responseJson = await response.json() as CibaAuthRequestIdResponse;
        return responseJson.auth_req_id;
    }

    private async getAccessTokenCiba(options: {
        authRequestId: string
    }): Promise<string> {
        const encodedParams = new URLSearchParams();
        encodedParams.set('grant_type', 'urn:openid:params:grant-type:ciba');
        encodedParams.set('auth_req_id', options.authRequestId);

        const credentials = Buffer.from(`${this.openGatewayClientId}:${this.openGatewayClientSecret}`).toString('base64');
        const url = `${this.openGatewayBaseUrl}/token`;

        const requestOptions = {
            method: 'POST',
            headers: {
                accept: 'application/json',
                'content-type': 'application/x-www-form-urlencoded',
                authorization: `Basic ${credentials}`
            },
            body: encodedParams.toString()
        } as RequestInit;

        this.logger.info(`URL called to get CIBA 2 auth request ID}`);

        const response = await fetch(url, requestOptions);

        if (response.status !== 200) {
            const errorBody = await response.json();
            this.logger.error(`Failed to get access token: ${response.status}`, { errorBody });
            throw new Error(`Failed to get access token: ${response.status}`);
        }

        const responseJson = await response.json() as TokenResponse;
        return responseJson.access_token;
    }
}