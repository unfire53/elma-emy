import { catalogIndex } from '../../../content/reading/repository';
export const GET = () => new Response(JSON.stringify(catalogIndex()), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
