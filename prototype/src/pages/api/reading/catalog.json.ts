import { readingCatalog } from '../../../content/reading/repository';
export const GET = () => new Response(JSON.stringify(readingCatalog), { headers: { 'Content-Type': 'application/json; charset=utf-8' } });
