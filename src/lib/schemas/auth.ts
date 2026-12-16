import { z } from 'zod';

export const userIdSchema = z
	.string()
	.regex(/^\d+$/, 'Only numeric digits (0–9) are allowed.')
	.length(9, 'Please enter your complete 9-digit User ID.');

export const mpinSchema = z
	.string()
	.regex(/^\d+$/, 'PIN must contain numeric digits (0–9) only.')
	.length(6, 'Please enter your complete 6-digit PIN.');

export const mpinLoginSchema = z.object({
	userId: userIdSchema,
	mpin: mpinSchema
});

export type MpinLoginInput = z.infer<typeof mpinLoginSchema>;

const maxAllowedBirthYear = new Date().getFullYear() - 18;

export const onboardingSchema = z.object({
	username: z
		.string()
		.trim()
		.refine((val) => Array.from(val).length >= 2, 'Username must be at least 2 characters.')
		.refine((val) => Array.from(val).length <= 20, 'Username cannot exceed 20 characters.'),
	birthYear: z
		.number({ message: 'Please select your birth year.' })
		.int()
		.min(1945, 'Please select a valid birth year.')
		.max(maxAllowedBirthYear, 'You must be at least 18 years old to join.'),
	gender: z.enum(['male', 'female'], {
		message: 'Please select your gender.'
	}),
	avatarUrl: z.string().optional().default('')
});

export type OnboardingInput = z.infer<typeof onboardingSchema>;
