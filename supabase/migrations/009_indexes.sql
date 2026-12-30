-- Indexes for the questions that the app asks most. They change no data and can be run again.

-- One page of the Leads tab: the best score first. The order must be the same as in `sorted` in leads/list/list.ts.
create index if not exists businesses_leads_page on businesses (trust_score desc nulls last, name, id) where merged_into is null;
-- One page of the failure list: the company that waited longest first.
create index if not exists businesses_failures_page on businesses (updated_at, name, id) where merged_into is null;
create index if not exists businesses_district on businesses (district) where merged_into is null;
create index if not exists businesses_pincode on businesses (pincode) where merged_into is null;

-- "Do we have this entry or this place of the map already?" is asked for every company that is saved.
create index if not exists business_sources_url on business_sources (source_url);
-- The companies and the numbers of one list.
create index if not exists contracts_list on contracts (data_source_id, business_id);
create index if not exists run_leads_business on run_leads (business_id);

-- The newest runs, and the runs of one list.
create index if not exists runs_newest on runs (created_at desc);
create index if not exists runs_list on runs ((plan->>'datasetId'), created_at desc);
create index if not exists campaigns_run on campaigns (run_id);

-- The page of one company.
create index if not exists score_history_business on score_history (business_id, created_at desc);
create index if not exists duplicate_candidates_second on duplicate_candidates (business_b);
