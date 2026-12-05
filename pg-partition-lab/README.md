<!-- hub-metadata
type: lab
id: pg-partition-lab
tag: Databases
tagColor: #0ea5e9
tagTextColor: #fff
title: PostgreSQL Partitioning Degradation Lab
description: A hands-on PostgreSQL 17 lab demonstrating B-Tree index degradation under memory pressure and how partitioning restores cache locality.
targetDir: pg-partition-lab
-->

# PostgreSQL Partitioning Degradation Lab

A local PostgreSQL 17 lab exploring performance degradation on an unpartitioned monolithic table under memory pressure.

## Quick Start (Database Only)

```bash
cd pg-partition-lab
docker compose up -d
```

Check container health:

```bash
docker compose ps
```
