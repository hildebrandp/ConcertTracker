import { Request, Response } from 'express';
import { getConcertConnection } from '../auth/concertAccess';
import { sessionToken } from '../auth/sessionCookie';
import { consumeSessionConfirmation } from '../auth/sessions';

export async function deleteAllConcertData(connection: Awaited<ReturnType<typeof getConcertConnection>>) {
    await connection.query('DELETE FROM EventParticipants WHERE user_id = @concert_owner');
    await connection.query('DELETE FROM EventBands WHERE user_id = @concert_owner');
    await connection.query('DELETE FROM ConcertEvents WHERE user_id = @concert_owner');
    await connection.query('DELETE FROM ConcertBands WHERE user_id = @concert_owner');
    await connection.query('DELETE FROM ConcertParticipants WHERE user_id = @concert_owner');
}

export const clear_AllData = async (req: Request, res: Response) => {
    console.debug('Call: clear_AllData');
    let connection;

    try {
        connection = await getConcertConnection(res);
        await connection.beginTransaction();

        const token = sessionToken(req);
        if (!token || !(await consumeSessionConfirmation(connection, token, 'clear_concerts'))) {
            await connection.rollback();
            res.status(403).json({ code: 'REAUTHENTICATION_REQUIRED' });
            return;
        }

        await deleteAllConcertData(connection);

        await connection.commit();
        res.status(200).json({ message: 'All data deleted successfully' });
    } catch (error) {
        if (connection) {
            try {
                await connection.rollback();
            } catch (rollbackError) {
                console.error('Rollback failed.');
            }
        }
        console.error('Error deleting all data.');
        res.status(500).json({ message: 'Database error' });
    } finally {
        if (connection) connection.end();
    }
};
