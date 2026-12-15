import { Context, PreTokenGenerationV2TriggerEvent } from "aws-lambda";
import { AuthorizationCodeTransactionService } from 'authorizationcodetransactionlayer';
import { Logger } from "@aws-lambda-powertools/logger";

const LOGGER_SERVICE_NAME = "CustomAuthentication"

const logger = new Logger({
    serviceName: LOGGER_SERVICE_NAME
});

const authorizationCodeService = new AuthorizationCodeTransactionService({
    tableName: process.env.AUTHORIZATION_CODE_TRANSACTION_TABLE_NAME!,
});

export const handler = async (event: PreTokenGenerationV2TriggerEvent, context: Context): Promise<PreTokenGenerationV2TriggerEvent> => {
    logger.info('Starting pre token generation handler....')

    if (event.version === '2' && (event.triggerSource === 'TokenGeneration_Authentication' || event.triggerSource == 'TokenGeneration_RefreshTokens')) {
        let scopes: string[] = []
        const phoneNumber = event.request.userAttributes.phone_number;
        const userScopeTransaction = await authorizationCodeService.getUserScopeTransaction(phoneNumber)

        if (!userScopeTransaction) {
            logger.error('User scope transaction not found')
            throw new Error('User scope transaction not found')
        }

        scopes = userScopeTransaction.scope.split(',')

        logger.info(`Adding scopes to user: ${scopes}`)

        event.response.claimsAndScopeOverrideDetails = {
            accessTokenGeneration: {
                scopesToAdd: scopes
            }
        };
    } else {
        logger.info('Trigger source is not TokenGeneration_Authentication or TokenGeneration_RefreshTokens, skipping scope addition')
    }

    return event;
};
