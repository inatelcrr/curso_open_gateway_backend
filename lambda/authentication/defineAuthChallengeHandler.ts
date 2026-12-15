import { Context, DefineAuthChallengeTriggerEvent } from "aws-lambda"
import { Logger } from '@aws-lambda-powertools/logger';

const logger = new Logger({
    serviceName: "CustomAuthentication"
});

export const handler = async (event: DefineAuthChallengeTriggerEvent, context: Context): Promise<DefineAuthChallengeTriggerEvent> => {
    logger.info('Starting define auth challenge handler..')
    if (event.request.session.length === 0) {
        logger.info('No previous session. Creating custom challenge');
        event.response.challengeName = 'CUSTOM_CHALLENGE';
        event.response.issueTokens = false;
    } else if (event.request.session.length === 1 &&
        event.request.session[0].challengeResult === true) {
        logger.info('Custom challenge passed. Issuing tokens');
        event.response.issueTokens = true;
    } else {
        logger.info('Challenge failed or too many attempts');
        event.response.issueTokens = false;
    }
    return event
}