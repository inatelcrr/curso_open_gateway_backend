import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, UpdateCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";
import { CognitoIdentityProviderClient, AdminGetUserCommand } from "@aws-sdk/client-cognito-identity-provider";

export type UserPhoneInfoGrantedScope = 'READ' | 'READ_WRITE';

export interface AuthenticatedUserInfo {
    userId?: string
    phone_number?: string
}

export interface UserPhoneInfo {
    id: string;
    phoneNumber: string;
    createdAt: number;
    grantedScope?: UserPhoneInfoGrantedScope;
    latestOpenGatewayVerification?: number;
    isSimSwapValid?: boolean,
    latestSimSwapChange?: number,
    isDeviceSwapValid?: boolean,
    latestDeviceSwap?: number,
    isNumberVerificationValid?: boolean,
}

export interface UserPhoneInfoApiResponse {
    id: string;
    phoneNumber: string;
    createdAt: number;
    grantedScope?: UserPhoneInfoGrantedScope;
    latestOpenGatewayVerification?: number;
    isSimSwapValid?: boolean,
    latestSimSwapChange?: number,
    isDeviceSwapValid?: boolean,
    latestDeviceSwap?: number,
    isNumberVerificationValid?: boolean,
}

export interface KycMatchApiRequest {
    transactionId: string,
    name?: string,
    idDocument?: string,
    email?: string,
    streetName?: string,
    streetNumber?: string,
}

export interface KycMatchDataValidationApi {
    content: string,
    match: boolean,
    matchScore: number,
    isApproved: boolean,
    isChecked: boolean,
    isAvailable: boolean,
}

export interface KycMatchApiResponse {
    validatedAt: number,
    idDocument?: KycMatchDataValidationApi,
    name?: KycMatchDataValidationApi,
    streetName?: KycMatchDataValidationApi,
    streetNumber?: KycMatchDataValidationApi,
    email?: KycMatchDataValidationApi,
}

export interface KycMatchDataValidationModel {
    content: string,
    match: boolean,
    matchScore: number,
    isApproved: boolean,
    isChecked: boolean,
    isAvailable: boolean,
}

export interface KycMatchModel {
    id: string,
    phoneNumber: string;
    validatedAt: number,
    idDocument?: KycMatchDataValidationModel,
    name?: KycMatchDataValidationModel,
    streetName?: KycMatchDataValidationModel,
    streetNumber?: KycMatchDataValidationModel,
    email?: KycMatchDataValidationModel,
}

export class UserPhoneInfoService {
    private docClient: DynamoDBDocumentClient;
    private userPhoneInfoTableName: string;
    private userRegistrationTableName: string;
    private cognitoIdentityProviderClient: CognitoIdentityProviderClient

    constructor(options: {
        userPhoneInfoTableName: string,
        userRegistrationTableName: string
    }) {
        const ddbClient = new DynamoDBClient({});
        this.docClient = DynamoDBDocumentClient.from(ddbClient, {
            marshallOptions: { removeUndefinedValues: true }
        });
        this.userPhoneInfoTableName = options.userPhoneInfoTableName
        this.userRegistrationTableName = options.userRegistrationTableName

        this.cognitoIdentityProviderClient = new CognitoIdentityProviderClient()
    }

    async createUserPhoneInfo(userPhoneInfo: UserPhoneInfo): Promise<UserPhoneInfo> {
        await this.docClient.send(new PutCommand({
            TableName: this.userPhoneInfoTableName,
            Item: userPhoneInfo
        }));
        return userPhoneInfo;
    }

    async updateUserPhoneInfo(id: string, updates: Partial<UserPhoneInfo>): Promise<UserPhoneInfo | null> {
        const updateExpression = Object.keys(updates)
            .map(key => `#${key} = :${key}`)
            .join(', ');

        const expressionAttributeNames = Object.keys(updates)
            .reduce((acc, key) => ({ ...acc, [`#${key}`]: key }), {});

        const expressionAttributeValues = Object.entries(updates)
            .reduce((acc, [key, value]) => ({ ...acc, [`:${key}`]: value }), {});

        try {
            const result = await this.docClient.send(new UpdateCommand({
                TableName: this.userPhoneInfoTableName,
                Key: { id },
                UpdateExpression: `SET ${updateExpression}`,
                ExpressionAttributeNames: expressionAttributeNames,
                ExpressionAttributeValues: expressionAttributeValues,
                ConditionExpression: 'attribute_exists(id)',
                ReturnValues: 'ALL_NEW'
            }));

            return result.Attributes as UserPhoneInfo;
        } catch (error: any) {
            if (error.name === 'ConditionalCheckFailedException') {
                return null
            }
            throw error;
        }
    }

    async getUserPhoneInfo(id: string): Promise<UserPhoneInfo | null> {
        const result = await this.docClient.send(new GetCommand({
            TableName: this.userPhoneInfoTableName,
            Key: { id },
        }));
        return result.Item as UserPhoneInfo || null;
    }

    async getAuthenticatedUserInfo(userPoolId: string, username: string): Promise<AuthenticatedUserInfo> {
        const command = new AdminGetUserCommand({
            UserPoolId: userPoolId,
            Username: username
        });

        const user = await this.cognitoIdentityProviderClient.send(command)

        const phone_number = user.UserAttributes?.find(attribute => attribute.Name === 'phone_number')
        const userId = user.UserAttributes?.find(attribute => attribute.Name === 'sub')

        return {
            phone_number: phone_number?.Value,
            userId: userId?.Value
        }
    }

    async createUserRegistration(kycMatchModel: KycMatchModel): Promise<KycMatchModel> {
        await this.docClient.send(new PutCommand({
            TableName: this.userRegistrationTableName,
            Item: kycMatchModel
        }));
        return kycMatchModel;
    }

    async getUserRegistration(id: string): Promise<KycMatchModel | null> {
        const result = await this.docClient.send(new GetCommand({
            TableName: this.userRegistrationTableName,
            Key: { id },
        }));
        return result.Item as KycMatchModel || null;
    }

    kycMatchModelToKycMatchApiResponse = (kycMatchModel: KycMatchModel): KycMatchApiResponse => {
        return {
            validatedAt: kycMatchModel.validatedAt,
            email: kycMatchModel.email,
            idDocument: kycMatchModel.idDocument,
            name: kycMatchModel.name,
            streetName: kycMatchModel.streetName,
            streetNumber: kycMatchModel.streetNumber
        }
    }
}