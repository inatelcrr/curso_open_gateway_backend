import { Context, CreateAuthChallengeTriggerEvent } from "aws-lambda"
import { Logger } from '@aws-lambda-powertools/logger';

const logger = new Logger({
    serviceName: "CustomAuthentication"
});

export const handler = async (event: CreateAuthChallengeTriggerEvent, context: Context): Promise<CreateAuthChallengeTriggerEvent> => {
    logger.info('Starting create auth challenge handler..');
    if (event.request.challengeName === 'CUSTOM_CHALLENGE') {
        logger.info('Generating custom challenge.');
        event.response.publicChallengeParameters = {
            message: 'Please provide your Open Gateway transactionId'
        };
        event.response.privateChallengeParameters = {};
        event.response.challengeMetadata = 'TRANSACTION_ID_REQUIRED';
    }
    return event;
}