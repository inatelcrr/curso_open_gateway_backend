import { DynamoDBClient } from "@aws-sdk/client-dynamodb";
import { DynamoDBDocumentClient, PutCommand, GetCommand, UpdateCommand, DeleteCommand } from "@aws-sdk/lib-dynamodb";

//---- API requests and responses ----
export type AuthorizationCodeFlow = 'SIGNIN' | 'SIGNUP' | 'USER_REGISTRATION' | 'RIDE_SHARING';

export interface AuthorizationCodeTransactionRequest {
    phoneNumber: string
    flowType: AuthorizationCodeFlow
}

export interface AuthorizationCodeTransactionResponse {
    transactionId: string
    expiresInSeconds: number
    baseUrl: string
    clientId: string
    callbackUrl: string
    state: string
}

export interface AuthorizationCodeStateRequest {
    phoneNumber: string
    transactionId: string
    authorizationCodeFlow: AuthorizationCodeFlow
}

export interface AuthorizationCodeCallbackResponse {
    transactionId?: string
    message: string
}

export interface SignInAnswer {
    transactionId: string
    flowType: AuthorizationCodeFlow
}

//---- Entity definitions ----
export interface AuthorizationCodeTransaction {
    id: string //123-456abc-789
    phoneNumber: string
    expiresInSeconds: number
    authorizationCode?: string
    flowType: AuthorizationCodeFlow
    ttl: number
}

const USER_SCOPE_PREFIX = "#SCOPE"

export interface AuthorizationCodeUserScopeTransaction {
    id: string //user phone number -> #SCOPE_+5535999...
    transactionId: string
    scope: string
    ttl: number
}

export class AuthorizationCodeTransactionService {
    private docClient: DynamoDBDocumentClient;
    private tableName: string;

    constructor(options: {
        tableName: string
    }) {
        const ddbClient = new DynamoDBClient({});
        this.docClient = DynamoDBDocumentClient.from(ddbClient, {
            marshallOptions: { removeUndefinedValues: true }
        });
        this.tableName = options.tableName
    }

    async createTransaction(options: {
        transactionId: string,
        phoneNumber: string,
        flowType: AuthorizationCodeFlow
    }): Promise<AuthorizationCodeTransaction> {
        const timestamp = Date.now()
        const expiresInSeconds = 5 * 60 //5 minutes ahead, in seconds
        const ttl = ~~(timestamp / 1000 + expiresInSeconds);

        const authorizationCodeTransaction: AuthorizationCodeTransaction = {
            id: options.transactionId,
            phoneNumber: options.phoneNumber,
            flowType: options.flowType,
            expiresInSeconds: expiresInSeconds,
            ttl: ttl
        }

        await this.docClient.send(new PutCommand({
            TableName: this.tableName,
            Item: authorizationCodeTransaction
        }));
        return authorizationCodeTransaction;
    }

    async getTransaction(id: string): Promise<AuthorizationCodeTransaction | null> {
        const result = await this.docClient.send(new GetCommand({
            TableName: this.tableName,
            Key: { id },
        }));
        return result.Item as AuthorizationCodeTransaction || null;
    }

    async deleteTransaction(id: string): Promise<AuthorizationCodeTransaction | null> {
        const result = await this.docClient.send(new DeleteCommand({
            TableName: this.tableName,
            Key: { id },
            ReturnValues: 'ALL_OLD'
        }));

        if (result.Attributes) {
            return result.Attributes as AuthorizationCodeTransaction;
        }
        return null;
    }

    async updateTransaction(transactionId: string, authorizationCode: string): Promise<void> {
        await this.docClient.send(new UpdateCommand({
            TableName: this.tableName,
            Key: { id: transactionId },
            UpdateExpression: 'SET authorizationCode = :authorizationCode',
            ExpressionAttributeValues: {
                ':authorizationCode': authorizationCode
            },
            ConditionExpression: 'attribute_exists(id)',
            ReturnValues: 'UPDATED_NEW'
        }));
    }

    async getUserScopeTransaction(phoneNumber: string): Promise<AuthorizationCodeUserScopeTransaction | null> {
        const result = await this.docClient.send(new GetCommand({
            TableName: this.tableName,
            Key: { id: `${USER_SCOPE_PREFIX}_${phoneNumber}` }
        }));
        return result.Item as AuthorizationCodeUserScopeTransaction || null;
    }

    async createUserScopeTransaction(options: {
        transactionId: string
        phoneNumber: string
        scope: string
    }): Promise<AuthorizationCodeUserScopeTransaction> {
        const expiresInSeconds = 43200 * 60 //43200 minutes ahead (30 days), in seconds. This must exist until the refresh token is valid
        const ttl = ~~(Date.now() / 1000 + expiresInSeconds);

        const userScopeTransaction: AuthorizationCodeUserScopeTransaction = {
            id: `${USER_SCOPE_PREFIX}_${options.phoneNumber}`,
            transactionId: options.transactionId,
            scope: options.scope,
            ttl: ttl
        }

        await this.docClient.send(new PutCommand({
            TableName: this.tableName,
            Item: userScopeTransaction
        }));
        return userScopeTransaction;
    }

    async deleteUserScopeTransaction(phoneNumber: string): Promise<AuthorizationCodeUserScopeTransaction | null> {
        const result = await this.docClient.send(new DeleteCommand({
            TableName: this.tableName,
            Key: { id: `${USER_SCOPE_PREFIX}_${phoneNumber}` },
            ReturnValues: 'ALL_OLD'
        }));

        if (result.Attributes) {
            return result.Attributes as AuthorizationCodeUserScopeTransaction;
        }
        return null;
    }
}