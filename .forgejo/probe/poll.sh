#!/bin/sh
# Waits in the job for the server of another container that shares the network of the job.
for _ in $(seq 1 1800); do
	if curl --silent --max-time 1 http://localhost:3000/healthz; then
		echo ' at localhost:3000'
		exit 0
	fi
	sleep 0.5
done
