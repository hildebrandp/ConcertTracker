import { json, Router } from 'express';
import { requireSharedVenueAdmin } from '../auth/concertAccess';
import { get_AllConcertBands, get_ConcertBand_ById, create_ConcertBand, update_ConcertBand_ById, delete_ConcertBand_ById } from '../controllers/concertBands';
import { get_AllConcertEvents, get_ConcertEvent_ById, create_ConcertEvent, update_ConcertEvent_ById, get_ConcertOverview, get_ConcertDetails, create_ConcertEvent_WithBands, update_ConcertEvent_WithBands, delete_ConcertEvent_ById } from '../controllers/concertEvents';
import { get_AllConcertParticipants, get_ConcertParticipant_ById, create_ConcertParticipant, update_ConcertParticipant_ById } from '../controllers/concertParticipants';
import { get_AllConcertVenues, get_ConcertVenue_ById, create_ConcertVenue, update_ConcertVenue_ById, delete_ConcertVenue_ById } from '../controllers/concertVenues';
import { searchSetlists } from '../controllers/setlistSearch';
import { get_AllEventBands, get_EventBand_ById, create_EventBand, update_EventBand_ById, get_AllEventBands_ByEventId, get_AllEventBands_Details_ByEventId } from '../controllers/eventBands';
import { get_AllEventParticipants, get_EventParticipant_ById, create_EventParticipant, update_EventParticipant_ById, delete_EventParticipant_ByEventAndParticipant } from '../controllers/eventParticipants';
import { get_StatsOverview } from '../controllers/statsOverview';
import { get_BandSummaries } from '../controllers/bandSummaries';
import { get_EventBandSummaries } from '../controllers/eventBandSummaries';
import { clear_AllData } from '../controllers/admin';

import { getSystemInfo, getSystemUpdates } from '../controllers/systemSettings';
import { exportDatabase, importDatabase } from '../controllers/databaseBackup';

import { disableConcertShare, enableConcertShare, getConcertShare, getSharedConcerts } from '../controllers/concertSharing';
import { getUserProfile, updateUserProfile } from '../controllers/userProfile';

const router = Router();

router.get('/settings/system', getSystemInfo);
router.get('/settings/updates', getSystemUpdates);
router.get('/admin/backup', exportDatabase);
router.post('/admin/backup', json({ limit: '100mb' }), importDatabase);
router.use(json());
router.get('/profile', getUserProfile);
router.patch('/profile', updateUserProfile);
router.get('/profile/concert-share', getConcertShare);
router.put('/profile/concert-share', enableConcertShare);
router.delete('/profile/concert-share', disableConcertShare);
router.post('/shared-concerts', getSharedConcerts);

// API routes for Concert-Bands
router.get('/concertBands', get_AllConcertBands);
router.get('/concertBands/:id', get_ConcertBand_ById);
router.post('/concertBands/', create_ConcertBand);
router.put('/concertBands/:id', update_ConcertBand_ById);
router.delete('/concertBands/:id', delete_ConcertBand_ById);

// API routes for Concert-Events
router.get('/concertEvents', get_AllConcertEvents);
router.get('/concertEvents/:id', get_ConcertEvent_ById);
router.get('/concertEvents/:id/details', get_ConcertDetails);
router.post('/concertEvents/', create_ConcertEvent);
router.post('/concertEvents/withBands', create_ConcertEvent_WithBands);
router.put('/concertEvents/:id/withBands', update_ConcertEvent_WithBands);
router.put('/concertEvents/:id', update_ConcertEvent_ById);
router.delete('/concertEvents/:id', delete_ConcertEvent_ById);

// API routes for Concert-Participants
router.get('/concertParticipants', get_AllConcertParticipants);
router.get('/concertParticipants/:id', get_ConcertParticipant_ById);
router.post('/concertParticipants/', create_ConcertParticipant);
router.put('/concertParticipants/:id', update_ConcertParticipant_ById);

// API routes for Concert-Venues
router.get('/concertVenues', get_AllConcertVenues);
router.get('/concertVenues/:id', get_ConcertVenue_ById);
router.post('/concertVenues/', create_ConcertVenue);
router.put('/concertVenues/:id', requireSharedVenueAdmin, update_ConcertVenue_ById);
router.delete('/concertVenues/:id', requireSharedVenueAdmin, delete_ConcertVenue_ById);

// API routes for Event-Bands
router.get('/eventBands', get_AllEventBands);
router.get('/eventBandsByEventId/:id', get_AllEventBands_ByEventId);
router.get('/eventBandsByEventId/:id/details', get_AllEventBands_Details_ByEventId);
router.get('/eventBands/:id/setlist-search', searchSetlists);
router.get('/eventBands/:id', get_EventBand_ById);
router.post('/eventBands/', create_EventBand);
router.put('/eventBands/:id', update_EventBand_ById);

// API routes for Event-Participants
router.get('/eventParticipants', get_AllEventParticipants);
router.get('/eventParticipants/:id', get_EventParticipant_ById);
router.post('/eventParticipants/', create_EventParticipant);
router.put('/eventParticipants/:id', update_EventParticipant_ById);
router.delete('/eventParticipants/byEvent/:eventId/participant/:participantId', delete_EventParticipant_ByEventAndParticipant);

// API routes for Stats-Overview
router.get('/statsOverview', get_StatsOverview);
router.get('/concertOverview', get_ConcertOverview);
router.get('/bandSummaries', get_BandSummaries);
router.get('/eventBandSummaries', get_EventBandSummaries);
router.delete('/admin/clearAll', clear_AllData);

export default router;

