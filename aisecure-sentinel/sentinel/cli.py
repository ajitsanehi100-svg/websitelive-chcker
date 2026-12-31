"""Command-line entry point for explicitly authorised bounded assessments."""
import argparse
import json
from .network import assess
from .policy import AssessmentJob, validate_job

def main():
    parser = argparse.ArgumentParser(prog="sentinel", description="AISecure Sentinel safe posture assessment")
    parser.add_argument("--target", required=True)
    parser.add_argument("--profile", choices=["web_posture"], default="web_posture")
    parser.add_argument("--authorisation-ref", required=True)
    parser.add_argument("--approved", action="store_true", help="Confirm written authorisation and approved scope")
    parser.add_argument("--max-requests", type=int, default=3)
    parser.add_argument("--budget-seconds", type=int, default=30)
    args = parser.parse_args()
    job = AssessmentJob(args.profile, args.target, args.approved, args.approved,
                        args.authorisation_ref, args.budget_seconds, args.max_requests)
    target = validate_job(job)
    print(json.dumps(assess(target), indent=2))
if __name__ == "__main__":
    main()
