import { argon2id, hash } from 'argon2';

export const hashPassword = (password: string): Promise<string> => hash(password, {
    type: argon2id,
    memoryCost: 64 * 1024,
    timeCost: 3,
    parallelism: 1,
});
