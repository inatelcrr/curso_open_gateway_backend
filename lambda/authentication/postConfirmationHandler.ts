import { Context, PostConfirmationTriggerEvent } from "aws-lambda"
import { Logger } from '@aws-lambda-powertools/logger';
import { UserPhoneInfoService } from 'userphoneinfolayer'

const logger = new Logger({
    serviceName: "CustomAuthentication"
});

const userPhoneInfoService = new UserPhoneInfoService({
    userPhoneInfoTableName: process.env.USER_PHONE_INFO_TABLE_NAME!,
    userRegistrationTableName: process.env.USER_REGISTRATION_TABLE_NAME!
});

export const handler = async (event: PostConfirmationTriggerEvent, context: Context): Promise<PostConfirmationTriggerEvent> => {
    logger.info('Starting post confirmation handler..')

    const phoneNumber = event.request.userAttributes.phone_number
    if (!phoneNumber) {
        logger.error('Phone number is required')
        throw new Error('Phone number is required')
    }

    await userPhoneInfoService.createUserPhoneInfo({
        id: event.userName,
        phoneNumber: phoneNumber,
        createdAt: Date.now(),
    })

    return event
}
