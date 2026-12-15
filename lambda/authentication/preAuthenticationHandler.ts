import { Context, PreAuthenticationTriggerEvent } from "aws-lambda"
import { Logger } from '@aws-lambda-powertools/logger';
import { UserPhoneInfoService } from 'userphoneinfolayer'

const logger = new Logger({
    serviceName: "CustomAuthentication"
});

const userPhoneInfoService = new UserPhoneInfoService({
    userPhoneInfoTableName: process.env.USER_PHONE_INFO_TABLE_NAME!,
    userRegistrationTableName: process.env.USER_REGISTRATION_TABLE_NAME!
});

export const handler = async (event: PreAuthenticationTriggerEvent, context: Context): Promise<PreAuthenticationTriggerEvent> => {
    logger.info('Starting pre authentication handler..')

    const userPhoneInfo = await userPhoneInfoService.getUserPhoneInfo(event.userName)
    if (!userPhoneInfo) {
        logger.info('User phone info not found')
        throw new Error('User phone info not found')
    } else {
        logger.info('User phone info found')
    }

    return event;
};
