-- Backfill provenance for domains imported by earlier AISecure global-feed syncs.
-- The exact policy_framework values were written by the old sync endpoint; manually added rows are not touched.
WITH feed_map(source_key,source_label,category,attribution) AS (
  VALUES
    ('ipfire:ads','IPFire DBL — Advertising','Advertising','Global feed: IPFire DBL community list'),
    ('ipfire:dating','IPFire DBL — Dating','Dating','Global feed: IPFire DBL community list'),
    ('ipfire:doh','IPFire DBL — DNS-over-HTTPS','DNS-over-HTTPS','Global feed: IPFire DBL community list'),
    ('ipfire:dynamic-dns','IPFire DBL — Dynamic DNS','Dynamic DNS','Global feed: IPFire DBL community list'),
    ('ipfire:gambling','IPFire DBL — Gambling','Gambling','Global feed: IPFire DBL community list'),
    ('ipfire:games','IPFire DBL — Games','Games','Global feed: IPFire DBL community list'),
    ('ipfire:malware','IPFire DBL — Malware','Malware','Global feed: IPFire DBL community list'),
    ('ipfire:phishing','IPFire DBL — Phishing','Phishing','Global feed: IPFire DBL community list'),
    ('ipfire:piracy','IPFire DBL — Piracy','Piracy','Global feed: IPFire DBL community list'),
    ('ipfire:porn','IPFire DBL — Pornography','Pornography','Global feed: IPFire DBL community list'),
    ('ipfire:shopping','IPFire DBL — Shopping','Shopping','Global feed: IPFire DBL community list'),
    ('ipfire:smart-tv','IPFire DBL — Smart TV','Smart TV','Global feed: IPFire DBL community list'),
    ('ipfire:social','IPFire DBL — Social Networks','Social Networks','Global feed: IPFire DBL community list'),
    ('ipfire:streaming','IPFire DBL — Streaming','Streaming','Global feed: IPFire DBL community list'),
    ('ipfire:url-shorteners','IPFire DBL — URL Shorteners','URL Shorteners','Global feed: IPFire DBL community list'),
    ('ipfire:violence','IPFire DBL — Violence','Violence','Global feed: IPFire DBL community list'),
    ('ipfire:vpn-proxies','IPFire DBL — VPN & Proxies','VPN & Proxies','Global feed: IPFire DBL community list'),
    ('opendns-top','OpenDNS Top Domains','Global Popular Domains','Global feed: OpenDNS public-domain-lists'),
    ('opendns-random','OpenDNS Random Domains','Global Random Domains','Global feed: OpenDNS public-domain-lists')
)
INSERT OR IGNORE INTO global_feed_items(organization_id,source_key,inventory_id,created_by_sync)
SELECT w.organization_id,m.source_key,w.id,1
FROM website_inventory w
JOIN feed_map m ON m.category=w.category AND m.attribution=w.policy_framework;

WITH feed_map(source_key,source_label,category) AS (
  VALUES
    ('ipfire:ads','IPFire DBL — Advertising','Advertising'),
    ('ipfire:dating','IPFire DBL — Dating','Dating'),
    ('ipfire:doh','IPFire DBL — DNS-over-HTTPS','DNS-over-HTTPS'),
    ('ipfire:dynamic-dns','IPFire DBL — Dynamic DNS','Dynamic DNS'),
    ('ipfire:gambling','IPFire DBL — Gambling','Gambling'),
    ('ipfire:games','IPFire DBL — Games','Games'),
    ('ipfire:malware','IPFire DBL — Malware','Malware'),
    ('ipfire:phishing','IPFire DBL — Phishing','Phishing'),
    ('ipfire:piracy','IPFire DBL — Piracy','Piracy'),
    ('ipfire:porn','IPFire DBL — Pornography','Pornography'),
    ('ipfire:shopping','IPFire DBL — Shopping','Shopping'),
    ('ipfire:smart-tv','IPFire DBL — Smart TV','Smart TV'),
    ('ipfire:social','IPFire DBL — Social Networks','Social Networks'),
    ('ipfire:streaming','IPFire DBL — Streaming','Streaming'),
    ('ipfire:url-shorteners','IPFire DBL — URL Shorteners','URL Shorteners'),
    ('ipfire:violence','IPFire DBL — Violence','Violence'),
    ('ipfire:vpn-proxies','IPFire DBL — VPN & Proxies','VPN & Proxies'),
    ('opendns-top','OpenDNS Top Domains','Global Popular Domains'),
    ('opendns-random','OpenDNS Random Domains','Global Random Domains')
)
INSERT OR IGNORE INTO global_feed_syncs(organization_id,source_key,source_label,category,last_sync_at)
SELECT DISTINCT i.organization_id,i.source_key,m.source_label,m.category,CURRENT_TIMESTAMP
FROM global_feed_items i
JOIN website_inventory w ON w.id=i.inventory_id
JOIN feed_map m ON m.source_key=i.source_key;
